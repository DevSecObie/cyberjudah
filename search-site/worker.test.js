import { test } from "node:test";
import assert from "node:assert/strict";
import { buildQueries, shape, KINDS } from "./worker.js";

test("one query per group, notes once each and Bishops first", () => {
  const qs = buildQueries("Edom", "", 0);
  assert.equal(qs.length, KINDS.length);
  const cls = qs.find((q) => q.filter === "kind = class");
  assert.equal(cls.distinct, "page");
  assert.deepEqual(cls.sort, ["rank:asc"]);
  assert.equal(qs.find((q) => q.filter === "kind = verse").distinct, undefined);
});

test("a single kind pages by 20", () => {
  const [q] = buildQueries("Edom", "verse", 2);
  assert.equal(q.limit, 20);
  assert.equal(q.offset, 40);
});

test("shape keeps formatted text and drops empty groups", () => {
  const results = KINDS.map(([k]) => (k === "verse"
    ? { estimatedTotalHits: 1, hits: [{ title: "Genesis 49:10", url: "/bible/genesis/49#v10", _formatted: { title: "Genesis 49:10", text: "The \u0001sceptre\u0002 shall not depart" } }] }
    : { estimatedTotalHits: 0, hits: [] }));
  const groups = shape(results, "");
  assert.equal(groups.length, 1);
  assert.equal(groups[0].label, "Scripture");
  assert.match(groups[0].hits[0].snippet, /\u0001sceptre\u0002/);
});

test("newest first and one teacher, with quotes stripped", () => {
  const [q] = buildQueries("Edom", "class", 0, { sort: "new", teacher: 'Bishop "Kani"' });
  assert.deepEqual(q.sort, ["date:desc"]);
  assert.equal(q.filter, 'kind = class AND teacher = "Bishop Kani"');
  assert.deepEqual(q.facets, ["teacher"]);
});

import { keywordsOf, sourcesOf, toLines, textOf } from "./ask.js";

test("ask keeps the question's own words", () => {
  assert.equal(keywordsOf("What did the classes teach about Edom?"), "edom");
  assert.equal(keywordsOf("Who is Esau in the Bible"), "esau");
});

test("ask numbers its sources and names the teacher", () => {
  const { sources, passages } = sourcesOf([
    { hits: [{ kind: "verse", title: "Genesis 36:1", url: "/bible/genesis/36#v1", _formatted: { text: "Now these are the generations of Esau, who is Edom." } }] },
    { hits: [{ kind: "class", title: "Edom's Achilles' Heel", url: "/classes/x", teacher: "Bishop Nathanyel", date: "2026-02-08", _formatted: { text: "Edom is …" } }] },
  ]);
  assert.equal(sources.length, 2);
  assert.equal(sources[1].n, 2);
  assert.match(passages, /\[2\] Edom's Achilles' Heel, taught by Bishop Nathanyel/);
  assert.equal(sources[0].text, undefined);
});

test("ask streams lines of JSON from either event shape", async () => {
  assert.equal(textOf('{"response":"a"}'), "a");
  assert.equal(textOf('{"choices":[{"delta":{"content":"b"}}]}'), "b");
  const src = new ReadableStream({ start(c) { const e = new TextEncoder(); c.enqueue(e.encode('data: {"response":"Edom "}\n\ndata: {"respo')); c.enqueue(e.encode('nse":"is Esau"}\n\ndata: [DONE]\n\n')); c.close(); } });
  const out = await new Response(toLines(src, { sources: [] })).text();
  const lines = out.trim().split("\n").map((l) => JSON.parse(l));
  assert.deepEqual(lines, [{ sources: [] }, { t: "Edom " }, { t: "is Esau" }, { done: true }]);
});

import { chunksOf, aboutSources, ask } from "./ask.js";

const NOTE = { title: "A Class", teacher: "Bishop Nathanyel", date: "2026-01-01", kind: "class", videoId: "abcdefghijk",
  body: "## Introduction\n\n[*[1:05](https://www.youtube.com/watch?v=abcdefghijk&t=65s)*] The opening words about Edom.\n\nMore said in the same moment.\n\n## Scriptures Opened\n\n[2:10](https://www.youtube.com/watch?v=abcdefghijk&t=130s) **Obadiah 1:8** wisdom perished from Teman." };

test("a class is cut into passages with their section and moment", () => {
  const c = chunksOf(NOTE.body);
  assert.deepEqual(c.map((x) => [x.section, x.t]), [["Introduction", 65], ["Scriptures Opened", 130]]);
  assert.equal(c[0].text, "[1:05] The opening words about Edom. More said in the same moment.");
});

test("asking about a class links each source to its moment in that class", () => {
  const { sources, passages } = aboutSources(NOTE, "/classes/2026/a-class", "What about Teman?");
  assert.equal(sources.find((s) => s.title.startsWith("Scriptures Opened")).url, "/classes/2026/a-class?t=130");
  assert.match(passages, /all from one class: "A Class", taught by Bishop Nathanyel/);
  assert.ok(sources.every((s) => !("text" in s)));
});

test("asking about anything but a note's own address is refused", async () => {
  const json = (b, s = 200) => ({ b, s });
  for (const about of ["https://example.com/x", "/classes/../../secret", "/api/index", "/bible/john/3"]) {
    const r = await ask(new Request("https://x/api/ask", { method: "POST", body: JSON.stringify({ q: "hello there", about }) }), { AI: {}, ASK_KV: {} }, json);
    assert.equal(r.s, 400, about);
  }
});
