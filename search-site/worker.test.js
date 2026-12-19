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
