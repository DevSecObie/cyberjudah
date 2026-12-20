// The site's own pages for everything a search finds, so nothing sends people to another site.
// Every page is drawn here from the published data set (data.cyberjudah.io/api/*, the engine's
// contract in engine/README.md): Bible chapters with what the classes taught on each verse,
// class / study / history / encyclopedia notes, the law handbook, precepts, cases and topics.
import { marked } from "./vendor/marked.esm.js";

const DATA = "https://data.cyberjudah.io";
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const day = (d) => { if (!d) return ""; const [y, m, dd] = String(d).split("-").map(Number); return new Date(y, m - 1, dd || 1).toLocaleDateString("en-US", { year: "numeric", month: "short", day: "numeric" }); };
const meta = (...xs) => xs.filter(Boolean).map(esc).join(" · ");
const KIND = { class: "Class", captains: "15 Min w/ The Captains", study: "4 Chapters a Day", history: "Our Hidden History", encyclopedia: "Encyclopedia", note: "Notes" };

// Teachers in the classes' order: Bishops Nathanyel, Yawasap, Kani, other Bishops, Deacons, Captains, others, Zakai last.
function rank(t = "") {
  const b = ["Bishop Nathanyel", "Bishop Yawasap", "Bishop Kani"].indexOf(t);
  if (b >= 0) return b;
  if (/zakai/i.test(t)) return 9;
  return /^Bishop /.test(t) ? 4 : /^Deacon /.test(t) ? 5 : /^Captain /.test(t) ? 6 : 7;
}
const byRank = (get) => (a, b) => rank(get(a)) - rank(get(b));

const cache = new Map();
function get(path) {
  if (!cache.has(path)) {
    cache.set(path, fetch(DATA + path).then((r) => { if (!r.ok) throw new Error(String(r.status)); return r.json(); })
      .catch((e) => { cache.delete(path); throw e; }));
  }
  return cache.get(path);
}

// Which paths are pages here. Anything else is not ours to draw.
const ROUTES = [
  [/^\/bible\/([a-z0-9-]+)\/(\d+)\/?$/, (el, path, params, [slug, n], hash) => reader(el, slug, n, hash)],
  [/^\/bible\/([a-z0-9-]+)\/?$/, (el, path, params, [slug]) => reader(el, slug, 1)],
  [/^\/(classes|captains|history)\/\d{4}\/[\w-]+\/?$/, note],
  [/^\/(study)\/[a-z0-9-]+\/\d+\/?$/, note],
  [/^\/(encyclopedia)\/[\w-]+\/?$/, note],
  [/^\/law\/[\w-]+\/([\w-]+)\/?$/, lawSection],
  [/^\/law\/([\w-]+)\/?$/, lawPart],
  [/^\/precepts\/([\w-]+)\/?$/, precept],
  [/^\/cases\/(?:[\w-]+\/)?([\w-]+)\/?$/, kase],
  [/^\/topics\/([\w-]+)\/?$/, topic],
  [/^\/people\/([\w-]+)\/?$/, person],
  [/^\/places\/([\w-]+)\/?$/, place],
  [/^\/people\/?$/, (el) => directory(el, "people")],
  [/^\/places\/?$/, (el) => directory(el, "places")],
  [/^\/bible\/?$/, bible],
  [/^\/law\/?$/, laws],
  [/^\/precepts\/?$/, precepts],
  [/^\/cases\/?$/, cases],
];
export const isPage = (path) => ROUTES.some(([re]) => re.test(path));

// ---------- pieces ----------

const head = (eyebrow, title, sub = "") =>
  `<header class="pg-head">${eyebrow ? `<span class="pg-eyebrow">${esc(eyebrow)}</span>` : ""}<h1>${esc(title)}</h1>${sub ? `<p class="pg-sub">${sub}</p>` : ""}</header>`;
const section = (title, inner) => (inner ? `<section class="pg-sec"><h2 class="tg-header">${esc(title)}</h2>${inner}</section>` : "");
const list = (rows) => (rows.length ? `<div class="tg-section pg-list">${rows.join("")}</div>` : "");
const link = (url, title, sub = "") => `<a class="tg-hit pg-row" href="${esc(url)}"><b>${esc(title)}</b>${sub ? `<small>${sub}</small>` : ""}</a>`;
const verses = (text = []) => text.map((v) => `<sup>${esc(v.verse)}</sup> ${esc(v.text)}`).join(" ");
// A resolved reference (laws, precepts, cases): its label, the verses, and the chapter's study note.
const refCard = (r) => `<div class="pg-ref"><a class="pg-ref-label" href="${esc(r.url)}">${esc(r.label)}${r.key ? ` <em>key</em>` : ""}</a>`
  + (r.text?.length ? `<p class="pg-kjv">${verses(r.text)}${r.more ? ` <span class="pg-more">…</span>` : ""}</p>` : "")
  + (r.study?.url ? `<a class="pg-mini" href="${esc(r.study.url)}">4 Chapters a Day on ${esc(r.study.range)}</a>` : "") + `</div>`;
const loading = `<div class="pg-wait"><div class="uv-dots" role="status" aria-label="Loading"><i></i><i></i><i></i><i></i><i></i></div></div>`;
const yt = (id, t = 0, auto = false) => `https://www.youtube-nocookie.com/embed/${encodeURIComponent(id)}?rel=0&playsinline=1${t ? `&start=${t}` : ""}${auto ? "&autoplay=1" : ""}`;
const video = (id, t = 0) => `<div class="pg-video"><iframe src="${yt(id, t)}" title="Class recording" loading="lazy" allow="accelerometer; autoplay; encrypted-media; picture-in-picture" allowfullscreen referrerpolicy="strict-origin-when-cross-origin"></iframe></div>`;

// ---------- notes (classes, captains, study, history, encyclopedia) ----------

marked.setOptions({ gfm: true, breaks: false });

function renderBody(md, videoId) {
  let src = String(md || "")
    .replace(/<!--\s*truncate\s*-->/g, "")
    .replace(/[ \t]+taught in \[[^\]]+\]\(\/study\/[^)]+\)/g, "")
    .replace(/<div class="class-video-mount" data-video-id="([\w-]{11})"><\/div>/g, "");
  let html = marked.parse(src);
  // "**Name:** ..." opens a speaker's line (Our Hidden History).
  html = html.replace(/<(li|p)>\s*<strong>([A-Z][^<:]{1,40}):<\/strong>\s*/g, '<$1><span class="who">$2</span>');
  // A timestamp into this class's own recording plays it here, at that moment.
  html = html.replace(/<a href="https:\/\/www\.youtube\.com\/watch\?v=([\w-]{11})(?:&amp;|&)t=(\d+)s?">([^<]*)<\/a>/g, (m, id, t, label) =>
    id === videoId ? `<button type="button" class="pg-time" data-t="${t}">${label}</button>` : `<a href="${esc(`https://www.youtube.com/watch?v=${id}&t=${t}s`)}" target="_blank" rel="noopener">${label}</a>`);
  // The chapters a class opens show as capsules, without the dot separators.
  html = html.replace(/<span class="opens">([\s\S]*?)<\/span>/g, (m, inner) => `<span class="opens">${inner.replace(/\s+·\s+/g, " ")}</span>`);
  return html;
}

async function note(el, path, params) {
  const d = await get(`/api/notes${path.replace(/\/$/, "")}.json`);
  const t = Math.max(0, Number.parseInt(params.get("t") || "0", 10) || 0);
  const eyebrow = d.kind === "study" ? KIND.study : KIND[d.kind] || "Notes";
  // The note's own "taught" line repeats the title block; only who else taught is kept from it.
  let body = renderBody(d.body, d.videoId);
  const taught = body.match(/<p class="taught">([\s\S]*?)<\/p>/);
  if (taught) body = body.replace(taught[0], "");
  const also = taught?.[1].match(/,\s*with ([^<·]+)$/)?.[1];
  const sub = meta(d.teacher && also ? `${d.teacher}, with ${also.trim()}` : d.teacher, day(d.date));
  // Desktop: the recording and the chapters it opens stay beside the notes.
  const opens = body.match(/<span class="opens">[\s\S]*?<\/span>/)?.[0] || "";
  if (opens) body = body.replace(opens, "");
  const side = `${d.videoId ? video(d.videoId, t) : ""}${opens ? `<div class="pg-body pg-opens">${opens}</div>` : ""}<div class="pg-where"></div>`;
  el.innerHTML = `<article class="pg pg-note">${head(eyebrow, d.title, sub)}<div class="pg-cols"><aside class="pg-side">${side}</aside><div class="pg-body pg-main">${body}</div></div></article>`;
  document.title = `${d.title} · CyberJudah`;
  whereIn(el.querySelector(".pg-where"), d.body).catch(() => {});
  el.querySelector(".pg-main").addEventListener("click", (e) => {
    const b = e.target.closest(".pg-time"); if (!b) return;
    const f = el.querySelector(".pg-video iframe"); if (!f) return;
    f.src = yt(d.videoId, Number(b.dataset.t), true);
    f.scrollIntoView({ behavior: "smooth", block: "nearest" });
  });
}

// ---------- the Bible ----------

let books;
const allBooks = () => (books ??= get("/api/kjv/books.json"));

async function book(el, path, params, [slug]) {
  const bs = await allBooks();
  const b = bs.find((x) => x.slug === slug); if (!b) throw new Error("404");
  document.title = `${b.book} · CyberJudah`;
  const n = b.chapters?.length ?? b.chapters;
  el.innerHTML = `<article class="pg">${head(b.testament || "The Bible", b.book)}<div class="pg-chapters">${Array.from({ length: n }, (_, i) => `<a href="/bible/${esc(slug)}/${i + 1}">${i + 1}</a>`).join("")}</div></article>`;
}

function teachingFor(c, v) {
  const inside = (spec) => String(spec || "").split(",").some((part) => { const [a, b] = part.split("-").map(Number); return v >= a && v <= (b || a); });
  const commentary = (c.commentary || []).filter((x) => inside(x.verses)).sort(byRank((x) => x.note?.teacher));
  const precepts = (c.precepts || []).filter((x) => inside(x.verses)).sort(byRank((x) => x.note?.teacher));
  const read = (c.read?.[v] || []).slice().sort(byRank((x) => x.teacher));
  return { commentary, precepts, read };
}

function verseDetail(c, people, places, v, set = new Set()) {
  const { commentary, precepts, read } = teachingFor(c, v);
  const from = (n, t, ts) => n ? `<a class="pg-from" href="${esc(n.url)}${t ? `?t=${t}` : ""}">${esc(n.label || n.title)}</a> <small>${meta(n.teacher, day(n.date), ts)}</small>` : "";
  const parts = [];
  if (commentary.length) parts.push(`<h3>What the classes taught</h3>` + commentary.map((x) => `<div class="pg-point">${(x.points || []).map((p) => `<p>${esc(p)}</p>`).join("")}<div class="pg-cite">${from(x.note, x.t, x.ts)}</div></div>`).join(""));
  if (precepts.length) parts.push(`<h3>Precepts</h3>` + precepts.map((x) => `<div class="pg-point"><a class="pg-ref-label" href="${esc(x.ref?.url)}">${esc(x.ref?.label)}</a>${x.kjv ? `<p class="pg-kjv">${esc(x.kjv)}</p>` : ""}${x.text ? `<p>${esc(x.text)}</p>` : ""}<div class="pg-cite">${from(x.note, 0, x.ts)}</div></div>`).join(""));
  const who = [...people.map((p) => ["people", p]), ...places.map((p) => ["places", p])].filter(([, p]) => p.verses?.includes(v));
  if (who.length) parts.push(`<h3>People and places</h3><p class="pg-chips">${who.map(([k, p]) => `<a class="pg-who" href="/${k}/${esc(p.id)}">${k === "people" ? avatar(set, p.id, p.name, 24) : ""}${esc(p.name)}</a>`).join("")}</p>`);
  if (read.length) parts.push(`<h3>Read in class</h3><div class="pg-reads">${read.slice(0, 40).map((x) => x.url
    ? `<a href="${esc(x.url)}?t=${x.t || 0}"><b>${esc(x.title)}</b><small>${meta(x.teacher, day(x.date), x.ts)}</small></a>`
    : `<span><b>${esc(x.title)}</b><small>${meta(x.teacher, day(x.date), x.ts)}</small></span>`).join("")}</div>`);
  return parts.length ? parts.join("") : `<p class="pg-none">Nothing has been written on this verse yet.</p>`;
}

async function chapter(el, path, params, [slug, n], hash) {
  const ch = Number(n);
  const [k, bs] = await Promise.all([get(`/api/kjv/${slug}/${ch}.json`), allBooks()]);
  const b = bs.find((x) => x.slug === slug);
  const count = b ? (b.chapters?.length ?? b.chapters) : ch;
  const i = bs.indexOf(b);
  const prev = ch > 1 ? `/bible/${slug}/${ch - 1}` : i > 0 ? `/bible/${bs[i - 1].slug}/${bs[i - 1].chapters?.length ?? bs[i - 1].chapters}` : "";
  const next = ch < count ? `/bible/${slug}/${ch + 1}` : i >= 0 && i < bs.length - 1 ? `/bible/${bs[i + 1].slug}/1` : "";
  document.title = `${k.book} ${ch} · CyberJudah`;
  const nav = `<nav class="pg-pager">${prev ? `<a href="${prev}" aria-label="Previous chapter">‹ Previous</a>` : "<span></span>"}<a href="/bible/${esc(slug)}">${esc(k.book)}</a>${next ? `<a href="${next}" aria-label="Next chapter">Next ›</a>` : "<span></span>"}</nav>`;
  el.innerHTML = `<article class="pg pg-chapter">${head("King James Version", `${k.book} ${ch}`, "Tap a verse to see what the classes taught on it.")}
    <div class="pg-study" hidden></div>
    <div class="pg-verses">${k.verses.map((v) => `<div class="pg-v" id="v${v.verse}"><button type="button" class="pg-vbtn" data-v="${v.verse}" aria-expanded="false"><sup>${v.verse}</sup> ${esc(v.text)}</button><div class="pg-vdetail" hidden></div></div>`).join("")}</div>
    ${nav}<div class="pg-cited"></div></article>`;
  // Desktop: "Notes that open this chapter" sits beside the verses.
  { const a = el.querySelector(".pg-chapter"); const cols = document.createElement("div"); cols.className = "pg-cols pg-cols-r";
    const main = document.createElement("div"); main.className = "pg-main"; const side = document.createElement("aside"); side.className = "pg-side";
    main.append(a.querySelector(".pg-study"), a.querySelector(".pg-verses"), a.querySelector(".pg-pager")); side.append(a.querySelector(".pg-cited"));
    cols.append(main, side); a.append(cols); }

  const want = Number((hash || "").replace(/^#v/, "")) || 0;
  let data = null;
  const open = (v, scroll) => {
    const row = el.querySelector(`#v${v}`); if (!row) return;
    const btn = row.querySelector(".pg-vbtn"); const det = row.querySelector(".pg-vdetail");
    const show = btn.getAttribute("aria-expanded") !== "true";
    btn.setAttribute("aria-expanded", String(show)); det.hidden = !show; row.classList.toggle("on", show);
    if (show) det.innerHTML = data ? verseDetail(data.c, data.people, data.places, v, data.set) : loading;
    if (scroll) row.scrollIntoView({ block: "center" });
  };
  el.querySelector(".pg-verses").addEventListener("click", (e) => { const b = e.target.closest(".pg-vbtn"); if (b) open(Number(b.dataset.v)); });
  if (want) { el.querySelector(`#v${want}`)?.classList.add("hl"); open(want, true); }

  const [c, people, places, set] = await Promise.all([
    get(`/api/concordance/${slug}/${ch}.json`).catch(() => ({})),
    get(`/api/people/by-chapter/${slug}/${ch}.json`).catch(() => []),
    get(`/api/places/by-chapter/${slug}/${ch}.json`).catch(() => []),
    portraitSet(),
  ]);
  data = { c, people, places, set };
  // A gold mark on every verse the classes taught or read.
  for (const v of k.verses) {
    const t = teachingFor(c, v.verse);
    if (t.commentary.length || t.precepts.length || t.read.length) el.querySelector(`#v${v.verse}`)?.classList.add("taught");
  }
  for (const row of el.querySelectorAll(".pg-v.on")) row.querySelector(".pg-vdetail").innerHTML = verseDetail(c, people, places, Number(row.id.slice(1)), set);
  // The chapter's study note, and every note that cites the chapter, Bishops first.
  const seen = new Set(); const cited = [];
  for (const x of c.cited_by || []) { if (seen.has(x.url.split("#")[0])) continue; seen.add(x.url.split("#")[0]); cited.push(x); }
  const study = cited.find((x) => x.url.startsWith(`/study/${slug}/${ch}`));
  if (study) { const s = el.querySelector(".pg-study"); s.hidden = false; s.innerHTML = `<a class="tg-hit pg-row pg-studylink" href="${esc(study.url)}"><b>4 Chapters a Day</b><small>${esc(study.label)}</small></a>`; }
  const rest = cited.filter((x) => x !== study).slice(0, 60);
  el.querySelector(".pg-cited").innerHTML = section("Notes that open this chapter", list(rest.map((x) => link(x.url, x.label, x.verses ? `Verses ${esc(x.verses)}` : ""))));
}

// ---------- the law handbook ----------

async function lawPart(el, path) {
  const idx = await get("/api/laws/index.json");
  const p = idx.find((x) => x.url.replace(/\/$/, "") === path.replace(/\/$/, "")); if (!p) throw new Error("404");
  document.title = `${p.title} · CyberJudah`;
  el.innerHTML = `<article class="pg">${head(`Law · Part ${p.n}`, p.title)}${list(p.sections.map((s) => link(s.url, `${s.id} · ${s.title}`)))}</article>`;
}

async function lawSection(el, path, params, [id], hash) {
  const s = await get(`/api/laws/${id.toUpperCase()}.json`);
  document.title = `${s.title} · CyberJudah`;
  const entries = s.entries.map((e) => `<div class="pg-law" id="${esc(e.id)}"><div class="pg-law-head"><span>${esc(e.id)}</span><p>${esc(e.text)}</p></div>${(e.refs || []).map(refCard).join("")}</div>`).join("");
  const cases = list((s.caseRefs || []).map((c) => link(c.url, c.name, esc(c.charge))));
  el.innerHTML = `<article class="pg">${head(`Law · ${s.part?.title || ""}`, `${s.id} · ${s.title}`, s.part ? `<a href="${esc(s.part.url)}">Part ${esc(s.part.n)}: ${esc(s.part.title)}</a>` : "")}${entries}${section("Cases under these laws", cases)}</article>`;
  if (hash) document.getElementById(decodeURIComponent(hash.slice(1)))?.scrollIntoView({ block: "start" });
}

// ---------- precepts, cases, topics ----------

async function precept(el, path, params, [slug]) {
  const p = await get(`/api/precepts/${slug}.json`);
  document.title = `${p.title} · CyberJudah`;
  const refs = p.refs.slice().sort((a, b) => Number(!!b.key) - Number(!!a.key));
  el.innerHTML = `<article class="pg">${head("Precept", p.title)}${refs.map(refCard).join("")}</article>`;
}

async function kase(el, path, params, [slug]) {
  const c = await get(`/api/cases/${slug}.json`);
  document.title = `${c.name} · CyberJudah`;
  const para = (xs) => (Array.isArray(xs) ? xs : [xs]).filter(Boolean).map((t) => `<p>${esc(t)}</p>`).join("");
  el.innerHTML = `<article class="pg">${head(`Case ${c.code || ""} · ${c.era || ""}`, c.name, `${c.verdictLabel ? `<span class="pg-badge">${esc(c.verdictLabel)}</span> ` : ""}${esc(c.charge)}`)}
    <div class="pg-body">${para(c.summary)}</div>
    ${section("The offense", `<div class="pg-body">${para(c.offenseFull || c.offense)}</div>`)}
    ${section("The judgment", `<div class="pg-body">${para(c.judgmentFull || c.judgment)}</div>`)}
    ${section("Laws", list((c.lawsResolved || []).map((l) => link(l.url, l.id, esc(l.text)))))}
    ${section("Precepts", list((c.preceptsResolved || []).map((p) => link(p.url, p.title))))}
    ${section("Scriptures", (c.refsResolved || []).map(refCard).join(""))}
    ${section("Where it was taught", list((c.taught || []).map((t) => link(t.url, t.title))))}
    ${section("Related cases", list((c.related || c.relatedCases || []).filter((r) => r.url).map((r) => link(r.url, r.name, esc(r.desc || r.charge)))))}
    ${section("See also", list((c.see || []).map((s) => link(s.url, s.title))))}</article>`;
}

async function topic(el, path, params, [slug]) {
  const t = await get(`/api/topics/${slug}.json`);
  document.title = `${t.label} · CyberJudah`;
  const items = (t.items || []).slice().sort((a, b) => rank(a.teacher) - rank(b.teacher) || String(b.date || "").localeCompare(String(a.date || "")));
  el.innerHTML = `<article class="pg">${head("Topic", t.label)}${list(items.map((x) => link(x.url, x.title || x.name, meta(KIND[x.kind] || "", x.teacher, day(x.date)))))}</article>`;
}

// ---------- people and places ----------

// The approved People portraits (copied from the app with their list); anyone else gets a letter.
let portraits;
const portraitSet = () => (portraits ??= fetch("/people/portraits.json").then((r) => r.json()).then((d) => new Set(d.ids)).catch(() => new Set()));
const initial = (name) => (String(name).replace(/^(the|a|an)\s+/i, "").match(/[A-Za-z]/)?.[0] ?? "?").toUpperCase();
function avatar(set, id, name, size = 40) {
  if (set.has(id)) return `<img class="pg-av" src="/people/${esc(id)}-${size * 2 <= 128 ? 128 : 256}.webp" alt="" width="${size}" height="${size}" loading="lazy">`;
  return `<span class="pg-av pg-av-letter s${size}" aria-hidden="true">${esc(initial(name))}</span>`;
}

// The map of the Bible lands (public/map/base.json, Natural Earth, public domain) with the place's pin.
let base;
const baseMap = () => (base ??= fetch("/map/base.json").then((r) => r.json()));
async function mapOf(pin, name) {
  if (!pin) return "";
  const m = await baseMap().catch(() => null); if (!m) return "";
  const { west, east, south, north, k, cos } = m.box;
  if (pin.lon < west || pin.lon > east || pin.lat < south || pin.lat > north) return "";
  const x = (pin.lon - west) * k * cos, y = (north - pin.lat) * k;
  const w = 150, h = 100; // about 17 by 10 degrees around the pin
  const vx = Math.min(Math.max(x - w / 2, 0), m.width - w), vy = Math.min(Math.max(y - h / 2, 0), m.height - h);
  return `<figure class="pg-map"><svg viewBox="${vx.toFixed(1)} ${vy.toFixed(1)} ${w} ${h}" role="img" aria-label="${esc(name)} on the map">
    <rect x="${vx}" y="${vy}" width="${w}" height="${h}" class="sea"/><path class="land" d="${m.land}"/><path class="lake" d="${m.lakes}"/><path class="river" d="${m.rivers}"/>
    <circle class="halo" cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="4.5"/><circle class="pin" cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="1.8"/>
    <text x="${(x + 3.6).toFixed(1)}" y="${(y - 3).toFixed(1)}">${esc(name)}</text></svg>
    <figcaption>${Math.abs(pin.lat).toFixed(2)}° ${pin.lat >= 0 ? "N" : "S"}, ${Math.abs(pin.lon).toFixed(2)}° ${pin.lon >= 0 ? "E" : "W"} · where Wikidata has the exact place</figcaption></figure>`;
}

// "genesis/29/35" -> "Genesis 29:35", linked to the verse on its chapter page.
async function verseLinks(keys, max = 36) {
  const bs = await allBooks();
  const name = Object.fromEntries(bs.map((b) => [b.slug, b.book]));
  const a = (k) => { const [b, c, v] = k.split("/"); return `<a href="/bible/${esc(b)}/${esc(c)}#v${esc(v)}">${esc(name[b] || b)} ${esc(c)}:${esc(v)}</a>`; };
  const shown = keys.slice(0, max).map(a).join("");
  const rest = keys.slice(max).map(a).join("");
  return `<div class="pg-refs">${shown}${rest ? `<details class="pg-moreless"><summary>Show every verse</summary>${rest}</details>` : ""}</div>`;
}
const family = (set, title, xs = []) => (xs.length ? `<div class="pg-fam"><span>${esc(title)}</span><p class="pg-chips">${xs.map((x) => `<a class="pg-who" href="/people/${esc(x.id)}">${avatar(set, x.id, x.name, 24)}${esc(x.name)}</a>`).join("")}</p></div>` : "");
const taughtList = (xs = []) => xs.slice().sort(byRank((x) => x.note?.teacher)).map((x) => `<div class="pg-point"><a class="pg-ref-label" href="${esc(x.url)}">${esc(x.verse)}</a>${(x.points || []).map((p) => `<p>${esc(p)}</p>`).join("")}<div class="pg-cite">${x.note ? `<a class="pg-from" href="${esc(x.note.url)}${x.t ? `?t=${x.t}` : ""}">${esc(x.note.label)}</a> <small>${meta(x.note.teacher, day(x.note.date), x.ts)}</small>` : ""}</div></div>`);
const capped = (rows, n = 12) => rows.length <= n ? rows.join("") : rows.slice(0, n).join("") + `<details class="pg-moreless"><summary>Show more</summary>${rows.slice(n).join("")}</details>`;

async function person(el, path, params, [id]) {
  const [p, set] = await Promise.all([get(`/api/people/${id}.json`), portraitSet()]);
  document.title = `${p.name} · CyberJudah`;
  const also = (p.names || []).filter((n) => n !== p.name);
  const fam = [family(set, "Father", p.father), family(set, "Mother", p.mother), family(set, "Brothers and sisters", p.siblings), family(set, "Wives and husbands", p.partners),
    family(set, "Children", p.children), family(set, "Line", p.line), family(set, "Descendants", p.descendants), family(set, "The same person", p.same)].join("");
  const classes = (p.classes || []).slice().sort((a, b) => String(b.date || "").localeCompare(String(a.date || "")));
  el.innerHTML = `<article class="pg pg-person"><div class="pg-cols pg-cols-l"><aside class="pg-side">${set.has(p.id) ? `<img class="pg-portrait" src="/people/${esc(p.id)}-256.webp" alt="${esc(p.name)}, an artistic representation" width="128" height="128">` : ""}${head(p.type === "Female" ? "Woman of the Bible" : p.type === "Male" ? "Man of the Bible" : "Person of the Bible", p.name, esc(p.description))}
    ${also.length || p.tribe ? `<p class="pg-sub pg-aka">${also.length ? `Also called ${also.map(esc).join(", ")}` : ""}${also.length && p.tribe ? " · " : ""}${esc(p.tribe || "")}</p>` : ""}
    ${fam ? section("Family", `<div class="pg-card">${fam}</div>`) : ""}</aside><div class="pg-main">
    ${section("What the classes taught", capped(taughtList(p.taught)))}
    ${section("Cases", list((p.cases || []).map((c) => link(c.url, c.name, meta(c.era)))))}
    ${section("Classes that read about them", list(classes.slice(0, 40).map((c) => link(c.verseUrl ? `${c.url}` : c.url, c.title, meta(KIND[c.kind] || "", day(c.date), c.verse)))))}
    ${section("In the Scripture", await verseLinks(p.verses || []))}</div></div></article>`;
}

async function place(el, path, params, [id]) {
  const p = await get(`/api/places/${id}.json`);
  document.title = `${p.name} · CyberJudah`;
  const also = (p.names || []).filter((n) => n !== p.name);
  el.innerHTML = `<article class="pg pg-place"><div class="pg-cols pg-cols-m"><aside class="pg-side">${head("Place in the Bible", p.name, esc(p.description))}
    ${also.length ? `<p class="pg-sub pg-aka">Also called ${also.map(esc).join(", ")}</p>` : ""}
    ${await mapOf(p.pin, p.name)}</aside><div class="pg-main">
    ${p.taught?.length ? section("What the classes taught", capped(taughtList(p.taught))) : ""}
    ${section("In the Scripture", await verseLinks(p.verses || []))}</div></div></article>`;
}

// A list with a filter field: People, Places.
async function directory(el, kind) {
  const [rows, set] = await Promise.all([get(`/api/${kind}/index.json`), portraitSet()]);
  const title = kind === "people" ? "People" : "Places";
  document.title = `${title} of the Bible · CyberJudah`;
  el.innerHTML = `<article class="pg">${head("The Bible", `${title} of the Bible`)}<input class="pg-filter" type="search" placeholder="Find a name" aria-label="Find a name"><div class="tg-section pg-list pg-dir"></div></article>`;
  const box = el.querySelector(".pg-dir");
  const draw = (q) => {
    const want = q.trim().toLowerCase();
    const hits = (want ? rows.filter((r) => r.names?.some((n) => n.toLowerCase().includes(want)) || r.name.toLowerCase().includes(want)) : rows).slice(0, 200);
    box.innerHTML = hits.map((r) => `<a class="tg-hit pg-row pg-row-av" href="/${kind}/${esc(r.id)}">${kind === "people" ? avatar(set, r.id, r.name, 44) : `<span class="pg-av pg-av-place" aria-hidden="true"></span>`}<span><b>${esc(r.name)}</b><small>${esc(r.description || "")}</small></span></a>`).join("") || `<p class="pg-none pg-pad">No name matches.</p>`;
  };
  el.querySelector(".pg-filter").addEventListener("input", (e) => draw(e.target.value));
  draw("");
}

// ---------- indexes ----------

async function bible(el) {
  const bs = await allBooks();
  document.title = "The Bible · CyberJudah";
  const groups = [...new Set(bs.map((b) => b.testament))];
  el.innerHTML = `<article class="pg">${head("King James Version, with the Apocrypha", "The Bible")}${groups.map((g) => section(g, `<div class="pg-books">${bs.filter((b) => b.testament === g).map((b) => `<a href="/bible/${esc(b.slug)}">${esc(b.book)}</a>`).join("")}</div>`)).join("")}</article>`;
}
async function laws(el) {
  const idx = await get("/api/laws/index.json");
  document.title = "The Law · CyberJudah";
  el.innerHTML = `<article class="pg">${head("Handbook", "The Law")}${list(idx.map((p) => link(p.url, `Part ${p.n}: ${p.title}`, p.sections.map((s) => esc(s.title)).join(" · "))))}</article>`;
}
async function precepts(el) {
  const idx = await get("/api/precepts/index.json");
  document.title = "Precepts · CyberJudah";
  el.innerHTML = `<article class="pg">${head("Index", "Precepts")}${list(idx.map((p) => link(p.url, p.title)))}</article>`;
}
async function cases(el) {
  const idx = await get("/api/cases/index.json");
  document.title = "Cases · CyberJudah";
  el.innerHTML = `<article class="pg">${head("Judgments in the Scripture", "Cases")}${(idx.eras || []).map((era) => section(era, list((idx.cases || []).filter((c) => c.era === era).map((c) => link(c.url, c.name, esc(c.charge)))))).join("")}</article>`;
}

// ---------- drawing a page ----------

export async function drawPage(el, url = location) {
  const path = decodeURI(url.pathname);
  const params = new URLSearchParams(url.search);
  document.getElementById("app")?.classList.remove("at-reader");
  el.innerHTML = loading;
  for (const [re, fn] of ROUTES) {
    const m = path.match(re);
    if (!m) continue;
    try {
      await fn(el, path, params, m.slice(1).filter((x) => x !== undefined && !["classes", "captains", "history", "study", "encyclopedia"].includes(x)), url.hash);
    } catch {
      el.innerHTML = `<article class="pg">${head("", "This page isn't here")}<p class="pg-none">It may have moved. Search for it instead.</p></article>`;
      document.title = "Not found · CyberJudah";
    }
    if (!url.hash) scrollTo(0, 0);
    return;
  }
}

// ---------- for the search page: names and the side panel ----------

// People and places by name (index files load once, when first needed).
const norm = (s) => String(s || "").toLowerCase().replace(/[^a-z0-9 ]+/g, " ").replace(/\s+/g, " ").trim();
let names;
const nameIndex = () => (names ??= Promise.all([get("/api/people/index.json").catch(() => []), get("/api/places/index.json").catch(() => [])])
  .then(([people, places]) => [...people.map((p) => ({ ...p, kind: "people" })), ...places.map((p) => ({ ...p, kind: "places" }))]
    .sort((a, b) => (b.verses || 0) - (a.verses || 0))));
export const warmNames = () => { nameIndex(); };

// Names that start with what was typed, best known first.
export async function nameSuggestions(q, n = 3) {
  const t = norm(q); if (t.length < 2) return [];
  const all = await nameIndex();
  const out = [];
  for (const x of all) { if ((x.names || [x.name]).some((m) => norm(m).startsWith(t))) out.push(x); if (out.length >= n) break; }
  const set = await portraitSet();
  return out.map((x) => ({ title: x.name, url: `/${x.kind}/${x.id}`, sub: x.kind === "people" ? (x.type === "Female" ? "Woman of the Bible" : "Person of the Bible") : "Place in the Bible",
    pic: x.kind === "people" && set.has(x.id) ? `/people/${x.id}-128.webp` : "", kind: x.kind }));
}

// A person or place whose name is exactly the search gets a panel beside the results, like a knowledge panel.
export async function panelFor(q) {
  const t = norm(q); if (t.length < 2) return "";
  const all = await nameIndex();
  const hit = all.find((x) => (x.names || [x.name]).some((m) => norm(m) === t)); if (!hit) return "";
  if (hit.kind === "people") {
    const [p, set] = await Promise.all([get(`/api/people/${hit.id}.json`), portraitSet()]);
    const fam = [family(set, "Father", p.father), family(set, "Mother", p.mother), family(set, "Wives and husbands", p.partners), family(set, "Children", (p.children || []).slice(0, 6))].join("");
    return `<section class="gs-kp">${set.has(p.id) ? `<img class="gs-kp-pic" src="/people/${esc(p.id)}-256.webp" alt="" width="96" height="96">` : ""}
      <h2>${esc(p.name)}</h2><p class="gs-kp-kind">${p.type === "Female" ? "Woman of the Bible" : p.type === "Male" ? "Man of the Bible" : "Person of the Bible"}${p.tribe ? ` · ${esc(p.tribe)}` : ""}</p>
      <p class="gs-kp-desc">${esc(p.description)}</p>${fam ? `<div class="gs-kp-fam">${fam}</div>` : ""}
      <a class="gs-kp-more" href="/people/${esc(p.id)}">More about ${esc(p.name)}</a></section>`;
  }
  const p = await get(`/api/places/${hit.id}.json`);
  return `<section class="gs-kp">${await mapOf(p.pin, p.name)}<h2>${esc(p.name)}</h2><p class="gs-kp-kind">Place in the Bible</p>
    <p class="gs-kp-desc">${esc(p.description)}</p><a class="gs-kp-more" href="/places/${esc(p.id)}">More about ${esc(p.name)}</a></section>`;
}

// ---------- the people and places a class read about, with their map ----------

// The verses a note reads ("/bible/<slug>/<n>#v<v>" links), by chapter.
function versesRead(body) {
  const by = new Map();
  for (const m of String(body || "").matchAll(/\/bible\/([a-z0-9-]+)\/(\d+)#v(\d+)/g)) {
    const k = `${m[1]}/${m[2]}`; if (!by.has(k)) by.set(k, new Set()); by.get(k).add(Number(m[3]));
  }
  return by;
}
async function whereIn(box, body) {
  if (!box) return;
  const by = [...versesRead(body)].slice(0, 40); if (!by.length) return;
  const found = await Promise.all(by.map(async ([k, vs]) => {
    const [people, places] = await Promise.all([get(`/api/people/by-chapter/${k}.json`).catch(() => []), get(`/api/places/by-chapter/${k}.json`).catch(() => [])]);
    const read = (x) => (x.verses || []).some((v) => vs.has(v));
    return { people: people.filter(read), places: places.filter(read) };
  }));
  const uniq = (xs) => [...new Map(xs.map((x) => [x.id, x])).values()];
  const people = uniq(found.flatMap((f) => f.people)), places = uniq(found.flatMap((f) => f.places));
  if (!people.length && !places.length) return;
  const set = await portraitSet();
  const rows = await Promise.all(places.slice(0, 30).map((p) => get(`/api/places/${p.id}.json`).catch(() => null)));
  const pins = rows.filter((r) => r?.pin).map((r) => ({ ...r.pin, name: r.name }));
  box.innerHTML = `${places.length ? `<div class="pg-sec"><div class="tg-header">Places in this class</div>${await mapMany(pins)}<p class="pg-chips">${places.map((p) => `<a class="pg-who" href="/places/${esc(p.id)}"><span class="pg-av pg-av-place s24" aria-hidden="true"></span>${esc(p.name)}</a>`).join("")}</p></div>` : ""}
    ${people.length ? `<div class="pg-sec"><div class="tg-header">People in this class</div><p class="pg-chips">${people.map((p) => `<a class="pg-who" href="/people/${esc(p.id)}">${avatar(set, p.id, p.name, 24)}${esc(p.name)}</a>`).join("")}</p></div>` : ""}`;

  // Marks keep one size at any zoom (set through the DOM: the page allows no inline styles).
  for (const t of box.querySelectorAll(".pg-map text[font-size]")) { t.style.setProperty("font-size", `${t.getAttribute("font-size")}px`); t.style.setProperty("stroke-width", `${Number(t.getAttribute("font-size")) / 4.4}px`); }}

// One map with every pin, framed around them.
async function mapMany(pins) {
  const m = await baseMap().catch(() => null); if (!m || !pins.length) return "";
  const { west, east, south, north, k, cos } = m.box;
  const pts = pins.filter((p) => p.lon >= west && p.lon <= east && p.lat >= south && p.lat <= north)
    .map((p) => ({ name: p.name, x: (p.lon - west) * k * cos, y: (north - p.lat) * k }));
  if (!pts.length) return "";
  const xs = pts.map((p) => p.x), ys = pts.map((p) => p.y);
  let w = Math.max(Math.max(...xs) - Math.min(...xs) + 40, 90), h = Math.max(Math.max(...ys) - Math.min(...ys) + 30, 60);
  if (w / h > 1.5) h = w / 1.5; else w = h * 1.5;
  w = Math.min(w, m.width); h = Math.min(h, m.height);
  const cx = (Math.max(...xs) + Math.min(...xs)) / 2, cy = (Math.max(...ys) + Math.min(...ys)) / 2;
  const vx = Math.min(Math.max(cx - w / 2, 0), m.width - w), vy = Math.min(Math.max(cy - h / 2, 0), m.height - h);
  const r = w / 150; // keep marks the same size whatever the zoom
  // A label that would sit on another is left off; its pin stays (the chips name every place).
  const labelled = [];
  for (const p of pts) { p.label = !labelled.some((q) => Math.abs(q.x - p.x) < 22 * r && Math.abs(q.y - p.y) < 6 * r); if (p.label) labelled.push(p); }
  const marks = pts.map((p) => `<circle class="halo" cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="${(3.2 * r).toFixed(2)}"/><circle class="pin" cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="${(1.5 * r).toFixed(2)}"/>${p.label ? `<text x="${(p.x + 2.6 * r).toFixed(1)}" y="${(p.y - 2 * r).toFixed(1)}" font-size="${(4.2 * r).toFixed(2)}">${esc(p.name)}</text>` : ""}`).join("");
  return `<figure class="pg-map"><svg viewBox="${vx.toFixed(1)} ${vy.toFixed(1)} ${w.toFixed(1)} ${h.toFixed(1)}" role="img" aria-label="The places in this class on the map">
    <rect x="${vx}" y="${vy}" width="${w}" height="${h}" class="sea"/><path class="land" d="${m.land}"/><path class="lake" d="${m.lakes}"/><path class="river" d="${m.rivers}"/>${marks}</svg>
    <figcaption>Pins where Wikidata has the exact place</figcaption></figure>`;
}

// ---------- a scripture opens over the page (as Bible Strong opens a verse in a study) ----------

const SCRIPTURE = /^\/bible\/([a-z0-9-]+)\/(\d+)\/?$/;
let sheet;
export async function openScripture(path, hash = "") {
  const m = path.match(SCRIPTURE); if (!m) return false;
  const [, slug, ch] = m;
  const r = (hash || "").match(/^#v(\d+)(?:-(\d+))?$/);
  const from = r ? Number(r[1]) : 0, to = r ? Number(r[2] || r[1]) : 0;
  if (!sheet) {
    sheet = document.createElement("dialog");
    sheet.className = "pg-sheet";
    sheet.setAttribute("aria-labelledby", "pg-sheet-title");
    document.querySelector(".tg.site")?.append(sheet) ?? document.body.append(sheet);
    sheet.addEventListener("click", (e) => { if (e.target === sheet || e.target.closest("[data-close]")) sheet.close(); else if (e.target.closest("a")) sheet.close(); });
  }
  sheet.innerHTML = `<div class="pg-sheet-in">${loading}</div>`;
  if (!sheet.open) sheet.showModal();
  try {
    const k = await get(`/api/kjv/${slug}/${ch}.json`);
    const ref = `${k.book} ${ch}${from ? `:${from}${to > from ? `-${to}` : ""}` : ""}`;
    const verses = k.verses.map((v) => `<p class="pg-sv${v.verse >= from && v.verse <= to ? " on" : ""}" id="sv${v.verse}"><sup>${v.verse}</sup> ${esc(v.text)}</p>`).join("");
    sheet.innerHTML = `<div class="pg-sheet-in"><header class="pg-sheet-head"><span class="pg-sheet-grab" aria-hidden="true"></span><h2 id="pg-sheet-title">${esc(ref)}</h2><span class="pg-sheet-kjv">KJV</span><a class="pg-sheet-go" href="/bible/${esc(slug)}/${esc(ch)}${from ? `#v${from}` : ""}">Open chapter</a><button type="button" class="pg-sheet-x" data-close aria-label="Close">✕</button></header>
      <div class="pg-sheet-text">${verses}</div></div>`;
    if (from) sheet.querySelector(`#sv${from}`)?.scrollIntoView({ block: "center" });
  } catch {
    sheet.innerHTML = `<div class="pg-sheet-in"><p class="pg-none">This scripture couldn't load. <button type="button" data-close>Close</button></p></div>`;
  }
  return true;
}
// On any page but the Bible's own, a scripture link opens the sheet instead of leaving.
document.addEventListener("click", (e) => {
  const a = e.target.closest?.("a[href^='/bible/']");
  if (!a || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
  if (a.closest(".pg-sheet, .pg-chapter, .pg-books, .pg-chapters, .pg-pager")) return;
  const u = new URL(a.href, location.href);
  if (!SCRIPTURE.test(u.pathname)) return;
  e.preventDefault();
  // A chapter the class opens goes to the moment in the notes where it was read.
  if (a.closest(".pg-opens") && jumpToReading(u.pathname)) return;
  openScripture(u.pathname, u.hash);
}, true);
function jumpToReading(path) {
  const link = document.querySelector(`.pg-note .pg-main a[href^="${CSS.escape(path)}#"], .pg-note .pg-main a[href="${CSS.escape(path)}"]`);
  const block = link?.closest("p, li, blockquote, h2, h3, div"); if (!block) return false;
  block.scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "center" });
  block.classList.remove("pg-flash"); void block.offsetWidth; block.classList.add("pg-flash");
  return true;
}

// ---------- the Bible: our app's reader (cyberjudah-app, Bible Strong's reader with our data) ----------

const READER = "https://web.cyberjudah.io";
async function reader(el, slug, n, hash = "") {
  const bs = await allBooks().catch(() => []);
  const b = bs.find((x) => x.slug === slug);
  const v = (hash || "").match(/^#v(\d+)(?:-(\d+))?$/);
  const src = `${READER}/bible/kjv/${encodeURIComponent(slug)}/${Number(n) || 1}${v ? `/${v[1]}${v[2] ? `-${v[2]}` : ""}` : ""}`;
  const title = b ? `${b.book} ${Number(n) || 1}` : "The Bible";
  document.title = `${title} · CyberJudah`;
  try { localStorage.setItem("cj-bible", `/bible/${slug}/${Number(n) || 1}`); } catch {}
  // The reader sits inside the site, under its header and above its tab bar, with a way back.
  el.innerHTML = `<div class="rd" role="region" aria-label="The Bible">
    <div class="rd-bar"><button type="button" class="rd-back" data-rd-back>${'<svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="m15 6-6 6 6 6"/></svg>'}<span>Back</span></button><b>${esc(title)}</b><a class="rd-all" href="/bible">Books</a></div>
    <iframe class="rd-frame" src="${esc(src)}" title="The Bible reader" allow="clipboard-write; autoplay; encrypted-media; fullscreen"></iframe></div>`;
  document.getElementById("app")?.classList.add("at-reader");
  el.querySelector("[data-rd-back]").addEventListener("click", () => document.getElementById("back")?.click());
}
// Leaving the reader gives the page back its search field and tab bar.
addEventListener("popstate", () => { if (!/^\/bible\/[a-z0-9-]+/.test(location.pathname)) document.getElementById("app")?.classList.remove("at-reader"); });
