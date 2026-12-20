// Builds public/verse-tags/<book>.json: the laws (Handbook of the Law) and the precept topics on each verse,
// from the published laws and precepts on data.cyberjudah.io, as the CyberJudah app's reader tags them.
// The reader draws them as chips after a verse, each linked to its own law entry or precept.
// Usage: node scripts/build-verse-tags.mjs
import { mkdir, rm, writeFile } from "node:fs/promises";
import { resolve } from "node:path";

const ORIGIN = "https://data.cyberjudah.io";
const outDir = resolve(import.meta.dirname, "../public/verse-tags");

const get = async (path) => {
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(`${ORIGIN}${path}`, { headers: { accept: "application/json" } });
    if (res.ok) return res.json();
    if (attempt >= 4) throw new Error(`${path}: ${res.status}`);
    await new Promise((done) => setTimeout(done, 1000 * (attempt + 1)));
  }
};
const inBatches = async (items, load, size = 8) => {
  const out = [];
  for (let i = 0; i < items.length; i += size) out.push(...(await Promise.all(items.slice(i, i + size).map(load))));
  return out;
};
// "27-28" -> 27, 28; "1,26" -> 1, 26
const versesOf = (ref) => String(ref.verses ?? "").split(",").flatMap((part) => {
  const m = /^\s*(\d+)(?:-(\d+))?\s*$/.exec(part);
  if (!m) return [];
  const from = Number(m[1]), to = Math.min(Number(m[2] ?? from), from + 200);
  return Array.from({ length: to - from + 1 }, (_, i) => from + i);
});

const precepts = await inBatches(await get("/api/precepts/index.json"), (row) => get(`/api/precepts/${row.slug}.json`));
const sections = (await get("/api/laws/index.json")).flatMap((part) => part.sections.map((s) => s.id));
const laws = await inBatches(sections, (id) => get(`/api/laws/${id}.json`));

// tags: key -> [label, page]; chapters: "book/chapter" -> verse -> keys
const tags = {}, chapters = {};
const add = (key, ref) => {
  if (!ref.slug || !ref.chapter) return;
  const chapter = (chapters[`${ref.slug}/${ref.chapter}`] ??= {});
  for (const verse of versesOf(ref)) (chapter[verse] ??= new Set()).add(key);
};
for (const p of precepts) {
  tags[`p:${p.slug}`] = [p.title, `/precepts/${p.slug}`];
  for (const ref of p.refs || []) add(`p:${p.slug}`, ref);
}
for (const s of laws) {
  for (const e of s.entries) {
    tags[`l:${e.id}`] = [e.id, `${s.url}#${e.id}`];
    for (const ref of e.refs || []) add(`l:${e.id}`, ref);
  }
}
// One file a book, with the tags its verses use: chapters -> verse -> keys.
const books = {};
for (const [key, verses] of Object.entries(chapters)) {
  const [book, ch] = key.split("/");
  const b = (books[book] ??= { tags: {}, chapters: {} });
  b.chapters[ch] = Object.fromEntries(Object.entries(verses).map(([v, ks]) => { for (const k of ks) b.tags[k] = tags[k]; return [v, [...ks].sort()]; }));
}
await rm(outDir, { recursive: true, force: true });
await mkdir(outDir, { recursive: true });
for (const [book, data] of Object.entries(books)) await writeFile(resolve(outDir, `${book}.json`), JSON.stringify(data));
console.log(`${Object.keys(tags).length} tags on ${Object.keys(chapters).length} chapters in ${Object.keys(books).length} books`);
