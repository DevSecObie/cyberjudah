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

import { isAppPath } from "./worker.js";
test("the app's Bible reader paths go to the app; the site's own pages stay", () => {
  for (const p of ["/bible/kjv/john/3", "/bible/john/3", "/bible/kjv/deut/31/22", "/_expo/static/js/web/x.js", "/strong/G25", "/assets/a.png"]) assert.equal(isAppPath(p), true, p);
  for (const p of ["/", "/bible", "/bible/john", "/people/moses", "/classes/2022/x", "/law/a", "/api/search", "/app.js"]) assert.equal(isAppPath(p), false, p);
});
