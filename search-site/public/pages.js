// The site's own pages for everything a search finds, so nothing sends people to another site.
// Every page is drawn here from the published data set (data.cyberjudah.io/api/*, the engine's
// contract in engine/README.md): Bible chapters with what the classes taught on each verse,
// class / study / history / encyclopedia notes, the law handbook, precepts, cases and topics.
import { marked } from "./vendor/marked.esm.js";
import { readingAids } from "./reading.js";
import { addExport } from "./export.js";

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
  [/^\/bible\/([a-z0-9-]+)\/(\d+)\/?$/, (el, path, params, [slug, n], hash) => bibleReader(el, slug, n, hash)],
  [/^\/bible\/([a-z0-9-]+)\/?$/, book],
  [/^\/(classes|captains|history)\/\d{4}\/[\w-]+\/?$/, note],
  [/^\/(study)\/[a-z0-9-]+\/\d+\/?$/, note],
  [/^\/(encyclopedia)\/[\w-]+\/?$/, note],
  [/^\/law\/[\w-]+\/([\w-]+)\/?$/, lawSection],
  [/^\/law\/([\w-]+)\/?$/, lawPart],
  [/^\/precepts\/([\w-]+)\/?$/, precept],
  [/^\/cases\/(?:[\w-]+\/)?([\w-]+)\/?$/, kase],
  [/^\/topics\/([\w-]+)\/?$/, topic],
  [/^\/library\/?$/, libraryHub],
  [/^\/doctrine\/?$/, doctrines],
  [/^\/doctrine\/([\w-]+)\/?$/, doctrine],
  [/^\/glossary\/?$/, glossary],
  [/^\/topics\/?$/, topics],
  [/^\/(classes|captains|history|study|encyclopedia)\/?$/, (el, path) => notesList(el, path.split("/")[1])],
  [/^\/books\/?$/, bookShelves],
  [/^\/books\/read\/([\w-]+)\/?$/, classBook],
  [/^\/books\/wikipedia\/([^/]+)\/?$/, wikiPage],
  [/^\/books\/([\w-]+)\/(\d+)\/?$/, bookChapter],
  [/^\/books\/([\w-]+)\/?$/, libraryBook],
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
const video = (id, t = 0, auto = false) => `<div class="pg-video"><iframe src="${yt(id, t, auto)}" title="Class recording"${auto ? "" : ' loading="lazy"'} allow="accelerometer; autoplay; encrypted-media; picture-in-picture" allowfullscreen referrerpolicy="strict-origin-when-cross-origin"></iframe></div>`;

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
  // Arriving from a class already playing in the reader (play=1): play on from that moment.
  const side = `${d.videoId ? video(d.videoId, t, t > 0 && params.get("play") === "1") : ""}<div class="pg-extras">${opens ? `<details class="pg-fold"><summary>Scriptures opened</summary><div class="pg-body pg-opens">${opens}</div></details>` : ""}<details class="pg-fold" hidden><summary>People and places</summary><div class="pg-where"></div></details></div>`;
  el.innerHTML = `<article class="pg pg-note">${head(eyebrow, d.title, sub)}<div class="pg-cols"><aside class="pg-side">${side}</aside><div class="pg-body pg-main">${body}</div></div></article>`;
  document.title = `${d.title} · CyberJudah`;
  // play=1 is for this arrival only: a reload or a shared link opens paused at the moment.
  if (params.get("play")) { const u = new URL(location.href); u.searchParams.delete("play"); history.replaceState(history.state, "", u); }
  // The people and places fold shows once there is something in it.
  const where = el.querySelector(".pg-where");
  whereIn(where, d.body).then(() => { if (where.children.length) where.parentElement.hidden = false; }).catch(() => {});
  // Arriving at a moment, a section or a place Back remembers is not the time to offer an older place.
  readingAids(el.querySelector(".pg-note"), path.replace(/\/$/, ""), { resume: !t && !location.hash && history.state?.y == null, title: d.title, ask: true });
  const api = `&enablejsapi=1&origin=${encodeURIComponent(location.origin)}`;
  el.querySelector(".pg-main").addEventListener("click", (e) => {
    const b = e.target.closest(".pg-time"); if (!b) return;
    const f = el.querySelector(".pg-video iframe"); if (!f) return;
    f.src = yt(d.videoId, Number(b.dataset.t), true) + api;
    f.scrollIntoView({ behavior: "smooth", block: "nearest" });
  });
  if (d.videoId) followVideo(el, api);
}

// While the recording plays, the notes know where it is. Read ahead, or scroll back, and a button
// offers the way to the part being taught now.
function followVideo(el, api) {
  const f = el.querySelector(".pg-video iframe"), main = el.querySelector(".pg-main");
  const marks = [...main.querySelectorAll(".pg-time")].map((b) => ({ b, t: Number(b.dataset.t) })).sort((x, y) => x.t - y.t);
  if (!f || !marks.length) return;
  if (!f.src.includes("enablejsapi")) f.src += api;
  const chip = document.createElement("button");
  chip.type = "button"; chip.className = "pg-now"; chip.hidden = true;
  chip.innerHTML = `<svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true" fill="currentColor"><path d="M8 5v14l11-7z"/></svg><span></span>`;
  el.querySelector(".pg-note").append(chip);
  let now = 0, playing = false, at = null;
  const clock = (s) => { const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = Math.floor(s % 60); return `${h ? `${h}:${String(m).padStart(2, "0")}` : m}:${String(x).padStart(2, "0")}`; };
  const show = () => {
    at = null; for (const m of marks) { if (m.t <= now + 1) at = m; else break; }
    if (!at || !playing) { chip.hidden = true; return; }
    const r = at.b.getBoundingClientRect(), off = r.bottom < 80 || r.top > innerHeight - 120;
    chip.hidden = !off;
    if (off) { chip.querySelector("span").textContent = `Jump to where the video is · ${clock(now)}`; chip.classList.toggle("up", r.bottom < 80); }
  };
  chip.addEventListener("click", () => {
    if (!at) return;
    const line = at.b.closest("p, li, h2, h3, blockquote") || at.b;
    line.scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "center" });
    line.classList.add("pg-now-at"); setTimeout(() => line.classList.remove("pg-now-at"), 2400);
    chip.hidden = true;
  });
  const listen = () => { try { f.contentWindow.postMessage(JSON.stringify({ event: "listening", id: 1, channel: "widget" }), "*"); } catch {} };
  const scroller = () => (innerWidth >= 1024 ? document.getElementById("main") : window) || window;
  const onScroll = () => { if (!f.isConnected) { off(); return; } if (playing) show(); };
  const onMsg = (e) => {
    if (!f.isConnected) { off(); return; }
    if (e.source !== f.contentWindow || !/^https:\/\/www\.youtube(-nocookie)?\.com$/.test(e.origin)) return;
    let m; try { m = typeof e.data === "string" ? JSON.parse(e.data) : e.data; } catch { return; }
    const ct = m?.info?.currentTime, ps = m?.info?.playerState;
    if (typeof ct === "number" && ct > 0) now = ct;
    if (typeof ps === "number") playing = ps === 1 || ps === 3;
    show();
  };
  const sc = scroller();
  function off() { removeEventListener("message", onMsg); sc.removeEventListener("scroll", onScroll); }
  addEventListener("message", onMsg); sc.addEventListener("scroll", onScroll, { passive: true });
  f.addEventListener("load", listen); listen();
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

// A class's point often opens with the verse's own words, then a colon: those words are set as
// scripture (serif, gold) and the class's teaching after them as commentary.
function pointHtml(p) {
  const m = /^\s*["“]?([^:"”]{6,160}?)["”]?:\s+([\s\S]+)$/.exec(String(p));
  if (m && /^[A-Z]/.test(m[1]) && !/\b(I|we|you|he|she)\b'/.test(m[1])) return `<p><q class="pg-scr">${esc(m[1])}</q> ${esc(m[2])}</p>`;
  return `<p>${esc(p)}</p>`;
}
function verseDetail(c, people, places, v, set = new Set()) {
  const { commentary, precepts, read } = teachingFor(c, v);
  const from = (n, t, ts) => n ? `<a class="pg-from" href="${esc(n.url)}${t ? `?t=${t}` : ""}">${esc(n.label || n.title)}</a> <small>${meta(n.teacher, day(n.date), ts)}</small>` : "";
  const parts = [];
  if (commentary.length) parts.push(`<h3>What the classes taught</h3>` + commentary.map((x) => `<div class="pg-point">${(x.points || []).map(pointHtml).join("")}<div class="pg-cite">${from(x.note, x.t, x.ts)}</div></div>`).join(""));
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
  el.innerHTML = `<article class="pg ct ct-law">${head(`The Law · Part ${p.n}`, p.title, esc(`${p.sections.length} topic${p.sections.length === 1 ? "" : "s"}`))}<ul class="ct-card">${p.sections.map((s) => `<li><a class="ct-row" href="${esc(s.url)}"><span class="ct-code">${esc(s.id)}</span><span class="ct-main"><b>${esc(s.title)}</b></span><span class="ct-side">${esc(`${s.laws || 0} law${s.laws === 1 ? "" : "s"}`)}</span></a></li>`).join("")}</ul></article>`;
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
// Grouped by book, in Bible order: the book's name once, then each chapter:verse as its own link
// (it still opens the scripture over the page). A long book shows its first verses and a button for
// the rest; a long list shows its first books and a button for the others.
async function verseLinks(keys, perBook = 12, books = 10) {
  if (!keys.length) return "";
  const bs = await allBooks();
  const name = Object.fromEntries(bs.map((b) => [b.slug, b.book]));
  const order = Object.fromEntries(bs.map((b, i) => [b.slug, i]));
  const by = new Map();
  for (const k of keys) { const [b, c, v] = k.split("/"); if (!by.has(b)) by.set(b, []); by.get(b).push([c, v]); }
  const groups = [...by].sort((x, y) => (order[x[0]] ?? 999) - (order[y[0]] ?? 999));
  const more = (n, what, inner) => `<button type="button" class="vr-more">${esc(`Show ${n} more${what}`)}</button><template class="vr-rest">${inner}</template>`;
  const group = ([b, vs]) => {
    const book = name[b] || b;
    const a = ([c, v]) => `<li><a href="/bible/${esc(b)}/${esc(c)}#v${esc(v)}" aria-label="${esc(`${book} ${c}:${v}`)}">${esc(c)}:${esc(v)}</a></li>`;
    const cut = vs.length <= perBook + 4 ? vs.length : perBook;
    const head = vs.slice(0, cut).map(a).join(""), rest = vs.slice(cut).map(a).join("");
    return `<div class="vr-book" role="listitem"><h3 class="vr-name">${esc(book)} <span class="vr-n">${vs.length}</span></h3><ul class="vr-refs" aria-label="${esc(`${book}, ${vs.length} verse${vs.length === 1 ? "" : "s"}`)}">${head}${rest ? `<li class="vr-li-more">${more(vs.length - cut, "", rest)}</li>` : ""}</ul></div>`;
  };
  // Fold the rest away only when it saves real room (more than three books).
  if (groups.length <= books + 3) books = groups.length;
  const first = groups.slice(0, books).map(group).join(""), others = groups.slice(books).map(group).join("");
  const summary = `${keys.length} verse${keys.length === 1 ? "" : "s"} in ${groups.length} book${groups.length === 1 ? "" : "s"}`;
  return `<div class="vr"><p class="vr-sum">${summary}</p><div class="vr-list" role="list">${first}</div>${others ? `<div class="vr-all">${more(groups.length - books, " books", `<div class="vr-list" role="list">${others}</div>`)}</div>` : ""}</div>`;
}
// "N more": shows the rest in place; the button goes and focus moves to the first link it revealed.
document.addEventListener("click", (e) => {
  const b = e.target.closest?.(".vr-more"); if (!b) return;
  const rest = b.nextElementSibling; if (!rest) return;
  const frag = rest.content.cloneNode(true), first = frag.querySelector("a");
  (b.closest(".vr-li-more") || b.parentElement).replaceWith(frag);
  first?.focus();
});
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
// ---------- the rest of the library: doctrine, the glossary, topics, and every note by its kind ----------

const HUB = [
  ["/classes", "Classes", "Every class with notes, by teacher."],
  ["/captains", "15 Min w/ The Captains", "The short teachings, by teacher."],
  ["/history", "Our Hidden History", "Every episode, newest first."],
  ["/study", "4 Chapters a Day", "Study notes on each chapter, by book."],
  ["/books", "Books", "Books to read here, and the books the classes read from."],
  ["/doctrine", "False Doctrines", "What is commonly taught, answered from the scriptures."],
  ["/topics", "Topics", "Classes and cases gathered by subject."],
  ["/glossary", "Glossary", "The words the classes use."],
  ["/encyclopedia", "Encyclopedia", "Longer articles on the main subjects."],
  ["/people", "People", "The people of the Bible."],
  ["/places", "Places", "The places of the Bible, on the map."],
  ["/law", "The Law", "The laws, statutes and judgments, with their scriptures."],
  ["/precepts", "Precepts", "Scriptures gathered by precept."],
  ["/cases", "Cases", "Judgments and blessings recorded in the Bible."],
  ["/bible", "The Bible", "King James Version, with the Apocrypha."],
];
async function libraryHub(el) {
  document.title = "The library · CyberJudah";
  el.innerHTML = `<article class="pg">${head("Browse", "The library", "Everything on the site, by section.")}${list(HUB.map(([url, title, sub]) => link(url, title, esc(sub))))}</article>`;
}

async function doctrines(el) {
  const idx = await get("/api/doctrine/index.json");
  document.title = "False Doctrines · CyberJudah";
  el.innerHTML = `<article class="pg">${head("Answered from the scriptures", "False Doctrines", "What is commonly taught, and what the scriptures and the classes say.")}${list(idx.map((d) => link(`/doctrine/${d.slug}`, d.name, esc(d.claim))))}</article>`;
}

async function doctrine(el, path, params, [slug]) {
  const [d, urls] = await Promise.all([get(`/api/doctrine/${slug}.json`), notesByVideo()]);
  document.title = `${d.name} · CyberJudah`;
  const said = (xs = []) => (xs.length ? momentsHtml(xs.slice().sort(byRank((x) => x.teacher)).map((x) => ({ ...x, said: x.text })), urls) : "");
  const rel = d.related || {};
  el.innerHTML = `<article class="pg bk">${head("False doctrine", d.name)}
    <div class="dc-claim"><span>The claim</span><p>${esc(d.claim)}</p></div>
    ${section("Answered from the scriptures", (d.answers || []).map((a) => `<div class="dc-answer">${(a.refs || []).map(refCard).join("")}${said(a.sense)}</div>`).join(""))}
    ${section("More scriptures", (d.scriptures || []).map((s) => `<div class="dc-answer">${refCard(s)}${said(s.points)}</div>`).join(""))}
    ${section("Books", (d.books || []).map((b) => `${list([link(b.url, b.title, esc([b.author, b.year].filter(Boolean).join(" · ")))])}${(b.pages || []).map((pg) => `${(pg.quotes || []).map((q) => `<blockquote class="dc-quote">${esc(q.text)}<cite>Page ${esc(pg.page)}</cite></blockquote>`).join("")}${said(pg.reads)}`).join("")}`).join(""))}
    ${section("Precepts", list((rel.precepts || []).map((x) => link(x.url, x.title))))}
    ${section("Cases", list((rel.cases || []).map((x) => link(x.url, x.name || x.title))))}
    ${section("Topics", list((rel.topics || []).map((x) => link(x.url, x.label || x.title))))}</article>`;
  playMoments(el);
}

async function glossary(el) {
  const g = await get("/api/glossary/index.json");
  document.title = "Glossary · CyberJudah";
  const rows = g.entries.slice().sort((a, b) => a.term.localeCompare(b.term));
  const letters = [...new Set(rows.map((r) => r.term.charAt(0).toUpperCase()))];
  catalog(el, {
    eyebrow: "The words the classes use", title: "Glossary", place: "Find a word", jump: "Letters", sub: esc(g.about || ""),
    groups: letters.map((L) => ({ id: `l-${L}`, label: L, note: " ",
      rows: rows.filter((r) => r.term.charAt(0).toUpperCase() === L).map((r) => ({ find: `${r.term} ${(r.aliases || []).join(" ")}`,
        html: `<div class="gl-entry" id="${esc(r.slug)}"><h3>${esc(r.term)}</h3>${r.aliases?.length ? `<small>Also: ${esc(r.aliases.join(", "))}</small>` : ""}<p>${esc(r.definition)}</p>
          <p class="gl-links">${[...(r.scripture || []).map((s) => `<a href="${esc(s.url)}">${esc(s.label)}</a>`), ...(r.see || []).map((s) => `<a href="${esc(s.url)}">${esc(s.title)}</a>`)].join("")}</p>
          ${(r.taught || []).map((t) => `<button type="button" class="bk-link gl-taught" data-video="${esc(t.video)}" data-t="${Number(t.seconds) || 0}" data-title="${esc(t.title)}">Taught in: ${esc(t.title)}</button>`).join("")}</div>` })) })),
  });
  el.querySelector(".ct").classList.add("ct-gloss", "ct-quiet");
  playMoments(el);
  if (location.hash) document.getElementById(decodeURIComponent(location.hash.slice(1)))?.scrollIntoView({ block: "start" });
}

async function topics(el) {
  const idx = await get("/api/topics/index.json");
  document.title = "Topics · CyberJudah";
  const rows = idx.slice().sort((a, b) => a.label.localeCompare(b.label));
  el.innerHTML = `<article class="pg">${head("By subject", "Topics", "Classes and cases gathered by subject.")}<div class="pg-books">${rows.map((t) => `<a href="${esc(t.url)}">${esc(t.label)}</a>`).join("")}</div></article>`;
}

// Every note of one kind. Classes and the Captains go by teacher, in the classes' order;
// history by year; the study notes by book, in the Bible's order.
const LISTS = {
  classes: { kind: "class", title: "Classes", eyebrow: "Notes on the classes", sub: "Every class with notes. The Bishops come first.", place: "Find a class or a teacher", by: "teacher" },
  captains: { kind: "captains", title: "15 Min w/ The Captains", eyebrow: "Short teachings", sub: "Every short teaching with notes.", place: "Find a teaching or a teacher", by: "teacher" },
  history: { kind: "history", title: "Our Hidden History", eyebrow: "Radio show", sub: "Every episode with notes, newest first.", place: "Find an episode", by: "year" },
  study: { kind: "study", title: "4 Chapters a Day", eyebrow: "Study notes", sub: "Notes on each chapter, in the Bible's order.", place: "Find a book or a chapter", by: "book" },
  encyclopedia: { kind: "encyclopedia", title: "Encyclopedia", eyebrow: "Articles", sub: "Longer articles on the main subjects.", place: "Find an article", by: "none" },
};
async function notesList(el, name) {
  const L = LISTS[name];
  const [all, bs] = await Promise.all([get("/api/notes/index.json"), L.by === "book" ? allBooks() : []]);
  document.title = `${L.title} · CyberJudah`;
  const notes = all.filter((n) => n.kind === L.kind);
  const newest = (a, b) => String(b.date || "").localeCompare(String(a.date || ""));
  const row = (n, sub) => ({ find: `${n.title} ${n.teacher || ""} ${n.year || ""} ${n.range || ""}`, html: `<a class="ct-row" href="${esc(n.url)}"><span class="ct-main"><b>${esc(n.title)}</b>${sub ? `<small>${esc(sub)}</small>` : ""}</span></a>` });
  let groups;
  if (L.by === "teacher") {
    const names = [...new Set(notes.map((n) => n.teacher || ""))].sort((a, b) => rank(a || "~") - rank(b || "~") || a.localeCompare(b));
    const named = names.filter(Boolean), order = [...named.filter((t) => !/zakai/i.test(t)), ...(names.includes("") ? [""] : []), ...named.filter((t) => /zakai/i.test(t))];
    groups = order.map((t, i) => ({ id: `t-${i}`, label: t || "Teacher not named", short: t ? t.replace(/^(Bishop|Deacon|Captain|Officer|Elder)\s+/, "") : "Not named", note: " ", rows: notes.filter((n) => (n.teacher || "") === t).sort(newest).map((n) => row(n, day(n.date))) }));
  } else if (L.by === "year") {
    const years = [...new Set(notes.map((n) => n.year))].sort().reverse();
    groups = years.map((y) => ({ id: `y-${y}`, label: String(y), note: " ", rows: notes.filter((n) => n.year === y).sort(newest).map((n) => row(n, meta(n.teacher, day(n.date)))) }));
  } else if (L.by === "book") {
    groups = bs.map((b) => ({ id: `b-${b.slug}`, label: b.book, note: " ", grid: true, rows: notes.filter((n) => n.book === b.book).sort((x, y) => (x.chapters?.[0] || 0) - (y.chapters?.[0] || 0)).map((n) => row(n)) })).filter((g) => g.rows.length);
  } else {
    groups = [{ id: "all", label: "Articles", note: " ", rows: notes.slice().sort((a, b) => a.title.localeCompare(b.title)).map((n) => row(n, n.summary)) }];
  }
  catalog(el, { eyebrow: L.eyebrow, title: L.title, sub: esc(L.sub), place: L.place, jump: L.by === "teacher" ? "Teachers" : L.by === "year" ? "Years" : "Books", groups });
  el.querySelector(".ct").classList.add("ct-quiet");
}

// ---------- books: the library's own books, and the books and pages read in the classes ----------

const slugOf = (t) => String(t || "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
const classBooks = () => get("/api/library/class-books.json");
const wikiPages = () => get("/api/library/class-wikipedia.json");
// A class's own page, by its recording, for the moments that have notes.
let noteByVideo;
const notesByVideo = () => (noteByVideo ||= get("/api/notes/index.json").then((ns) => new Map(ns.filter((n) => n.videoId).map((n) => [n.videoId, n.url]))).catch(() => new Map()));
const SHELVES = ["Writings outside the 80 books", "Historians and writers of antiquity", "History and scholarship", "Dictionaries, encyclopedias, concordances and commentaries", "Other Bibles and manuscripts", "Papal bulls, laws, treaties and reports", "Other religions' scriptures and writings", "Psychology and the family"];

// A cover: the library's own, or the title set as one.
const coverOf = (b) => `<span class="bk-cv">${b.cover ? `<img src="${esc(DATA + b.cover)}" alt="" loading="lazy">` : `<span class="bk-cv-plain"><b>${esc(b.title)}</b><small>${esc(b.author || "")}</small></span>`}</span>`;
const tile = (b, url, where) => `<a class="bk-card" href="${esc(url)}">${coverOf(b)}<b>${esc(b.title)}</b><small>${esc(where)}</small></a>`;
const byTitle = (a, b) => a.title.replace(/^(the|a|an)\s+/i, "").localeCompare(b.title.replace(/^(the|a|an)\s+/i, ""));

async function bookShelves(el) {
  const [lib, read, wiki] = await Promise.all([get("/api/library/index.json"), classBooks(), wikiPages()]);
  document.title = "Books · CyberJudah";
  const mine = new Map(lib.map((b) => [b.slug, b]));
  const held = (b) => mine.get(b.slug) || lib.find((x) => slugOf(x.title) === slugOf(b.title));
  const shelves = [...SHELVES, ...new Set(read.map((b) => b.shelf).filter((s) => !SHELVES.includes(s)))].filter((s) => read.some((b) => b.shelf === s));
  const row = (b) => { const own = held(b); return { find: `${b.title} ${b.author || ""} ${b.shelf}`, html: own ? tile(own, `/books/${own.slug}`, "Read here") : tile(b, `/books/read/${slugOf(b.title)}`, "In the classes") }; };
  catalog(el, {
    eyebrow: "Books", title: "The library", place: "Search by title or author", jump: "Shelves",
    sub: "Books to read here in full, and every book and page the classes read from, with the moments they were read.",
    groups: [
      { id: "here", short: "Read here", label: "Read here in full", note: " ", rows: lib.slice().sort(byTitle).map((b) => ({ find: `${b.title} ${b.author || ""}`, html: tile(b, `/books/${b.slug}`, [b.author, b.year].filter(Boolean).join(" · ")) })) },
      ...shelves.map((s, i) => ({ id: `shelf-${i}`, short: s.split(/[,:]| and /)[0], label: s, note: " ", rows: read.filter((b) => b.shelf === s).sort(byTitle).map(row) })),
      { id: "wikipedia", short: "Wikipedia", label: "Wikipedia pages read on screen", note: " ", grid: true,
        rows: wiki.slice().sort(byTitle).map((w) => ({ find: w.title, html: `<a class="ct-row" href="/books/wikipedia/${encodeURIComponent(w.wiki)}"><span class="ct-main"><b>${esc(w.title)}</b></span></a>` })) },
    ],
  });
  for (const c of el.querySelectorAll(".ct-group:not(#ct-wikipedia) .ct-card")) c.classList.add("bk-shelf");
  el.querySelector(".ct").classList.add("ct-quiet");
}

// One real example on the home page: a verse, what a Bishop taught on it, and the moment in the class.
export async function homeExample(el, slug = "genesis", ch = 49, v = 10) {
  if (!el) return;
  try {
    const [k, c] = await Promise.all([get(`/api/kjv/${slug}/${ch}.json`), get(`/api/concordance/${slug}/${ch}.json`)]);
    const verse = (k.verses || []).find((x) => Number(x.verse) === v), t = teachingFor(c, v).commentary.find((x) => x.points?.length && x.note?.url);
    if (!verse || !t) throw new Error("none");
    const ref = `${k.book} ${ch}:${v}`;
    el.innerHTML = `<div class="hm-head"><h2 id="hm-ex-h">What you'll find</h2><a href="/bible/${esc(slug)}/${ch}#v${v}">Open the chapter</a></div>
      <div class="hm-ex"><a class="hm-ex-ref" href="/bible/${esc(slug)}/${ch}#v${v}">${esc(ref)}</a><p class="pg-kjv">${esc(verse.text)}</p>
      <div class="hm-ex-said">${avatarFor(await portraitSet(), t.note.teacher)}<div><b>${esc(t.note.teacher || "")}</b><small>${esc(t.note.label)}${t.note.date ? ` · ${esc(day(t.note.date))}` : ""}</small>${pointHtml(t.points[0])}
      <a class="hm-ex-at" href="${esc(`${t.note.url}?t=${Number(t.t) || 0}`)}"><svg width="14" height="14" viewBox="0 0 24 24" aria-hidden="true" fill="currentColor"><path d="M8 5v14l11-7z"/></svg>Hear it at ${esc(t.ts || clockOf(Number(t.t) || 0))}</a></div></div></div>`;
    el.hidden = false;
  } catch { el.hidden = true; }
}

// The library on the home page: a row of covers, and all of them a tap away.
export async function homeShelf(el) {
  if (!el) return;
  try {
    const lib = await get("/api/library/index.json");
    el.innerHTML = `<div class="hm-head"><h2 id="hm-shelf-h">The library</h2><a href="/books">All books</a></div><div class="bk-row">${lib.slice().sort(byTitle).map((b) => tile(b, `/books/${b.slug}`, "Read here")).join("")}</div>`;
    el.hidden = false;
  } catch { el.hidden = true; }
}

// The moments a book or page was read: swipe through them, each playing here at that moment.
function momentsHtml(moments, urls) {
  return `<div class="bk-moments${moments.length === 1 ? " one" : ""}">${moments.map((m) => `<article class="bk-moment"><button type="button" class="bk-play" data-video="${esc(m.video)}" data-t="${Number(m.t) || 0}" data-title="${esc(m.title)}" aria-label="Play this moment of ${esc(m.title)}"><span class="bk-thumb">${thumbImg(m.video)}<span class="bk-go" aria-hidden="true"></span></span></button><div class="bk-moment-in"><b>${esc(m.title)}</b><small>${esc([m.teacher, day(m.date), m.ts || (m.t ? clockOf(m.t) : "")].filter(Boolean).join(" · "))}</small>${m.said ? `<blockquote>${esc(m.said)}</blockquote>` : ""}${m.page ? `<p class="bk-at">Read from page ${esc(m.page)}</p>` : ""}${urls.get(m.video) ? `<a class="bk-link" href="${esc(`${urls.get(m.video)}?t=${Number(m.t) || 0}`)}">Read the class notes</a>` : ""}</div></article>`).join("")}</div>`;
}
const clockOf = (t) => { const h = Math.floor(t / 3600), m = Math.floor((t % 3600) / 60), s = t % 60; return `${h ? `${h}:${String(m).padStart(2, "0")}` : m}:${String(s).padStart(2, "0")}`; };
function playMoments(el) {
  el.addEventListener("click", (e) => {
    const ask = e.target.closest("button[data-ask]");
    if (ask) { dispatchEvent(new CustomEvent("cj-ask", { detail: { q: ask.dataset.ask } })); return; }
    const b = e.target.closest("button[data-video]"); if (!b) return;
    // A moment's card plays in place; one recording at a time.
    if (b.classList.contains("bk-play")) {
      for (const v of el.querySelectorAll(".bk-moment .pg-video")) v.replaceWith(v.bkWas);
      const box = document.createElement("div"); box.innerHTML = video(b.dataset.video, Number(b.dataset.t), true);
      const v = box.firstElementChild; v.bkWas = b; b.replaceWith(v); return;
    }
    let sheet = document.querySelector("dialog.bk-player");
    if (!sheet) { sheet = document.createElement("dialog"); sheet.className = "pg-sheet bk-player"; sheet.addEventListener("click", (ev) => { if (ev.target === sheet || ev.target.closest("[data-close]")) sheet.close(); }); sheet.addEventListener("close", () => { sheet.innerHTML = ""; }); document.getElementById("app").append(sheet); }
    sheet.innerHTML = `<div class="pg-sheet-in"><header class="pg-sheet-head"><span class="pg-sheet-grab" aria-hidden="true"></span><h2>${esc(b.dataset.title)}</h2><button type="button" class="pg-sheet-x" data-close aria-label="Close">✕</button></header><div class="bk-player-in">${video(b.dataset.video, Number(b.dataset.t), true)}</div></div>`;
    sheet.showModal();
  });
}
// The top of a book's page: its cover beside its name, and a question to the AI about it.
const bookTop = (b, where, extra = "", start = "") => `<div class="bk-top">${coverOf(b)}<div class="bk-top-in"><h1>${esc(b.title)}</h1>${b.subtitle ? `<p>${esc(b.subtitle)}</p>` : ""}<small>${esc([b.author, b.year].filter(Boolean).join(" · "))}</small><small class="bk-where${where === "Read here" ? " here" : ""}">${esc(where)}</small>${extra}<div class="bk-acts">${start}<button type="button" class="bk-ask" data-ask="${esc(`What did the classes teach from ${b.title}${b.author ? ` by ${b.author}` : ""}?`)}"><svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3c.6 4.2 2.8 6.4 7 7-4.2.6-6.4 2.8-7 7-.6-4.2-2.8-6.4-7-7 4.2-.6 6.4-2.8 7-7Z"/></svg>Ask about this book</button></div></div></div>`;

async function classBook(el, path, params, [slug]) {
  const [all, urls] = await Promise.all([classBooks(), notesByVideo()]);
  const b = all.find((x) => slugOf(x.title) === slug); if (!b) throw new Error("404");
  document.title = `${b.title} · CyberJudah`;
  el.innerHTML = `<article class="pg bk bk-only">${bookTop(b, "In the classes")}
    ${section("In the classes", momentsHtml((b.moments || []).slice().sort(byRank((m) => m.teacher)), urls))}</article>`;
  playMoments(el);
}

async function wikiPage(el, path, params, [name]) {
  const [all, urls] = await Promise.all([wikiPages(), notesByVideo()]);
  const w = all.find((x) => x.wiki === decodeURIComponent(name)); if (!w) throw new Error("404");
  document.title = `${w.title} · CyberJudah`;
  el.innerHTML = `<article class="pg bk bk-only">${head("Wikipedia page read on screen", w.title)}${section("In the classes", momentsHtml((w.moments || []).slice().sort(byRank((m) => m.teacher)), urls))}</article>`;
  playMoments(el);
}

async function libraryBook(el, path, params, [slug]) {
  const [b, urls] = await Promise.all([get(`/api/library/${slug}/book.json`), notesByVideo()]);
  document.title = `${b.title} · CyberJudah`;
  const vols = [...new Set(b.chapters.map((c) => c.volume || ""))];
  const chapters = vols.map((v) => `${v && vols.length > 1 ? `<h3 class="bk-vol">${esc(v)}</h3>` : ""}${list(b.chapters.filter((c) => (c.volume || "") === v).map((c) => link(`/books/${slug}/${c.k}`, [c.n, c.title].filter(Boolean).join(". ") || `Part ${c.k + 1}`, c.topics ? esc(c.topics) : "")))}`).join("");
  const last = localStorage.getItem(`cj-book:${slug}`);
  const lastCh = last != null && b.chapters.find((c) => String(c.k) === last);
  const reads = (b.reads || []).slice().sort(byRank((r) => r.teacher));
  const start = `<a class="bk-start" href="/books/${esc(slug)}/${lastCh ? lastCh.k : b.chapters[0]?.k ?? 0}">${lastCh ? `Continue: ${esc(lastCh.title || `Part ${lastCh.k + 1}`)}` : "Start reading"}</a>`;
  el.innerHTML = `<article class="pg bk">${bookTop(b, "Read here", `${b.publisher ? `<small>${esc(b.publisher)}</small>` : ""}${b.license ? `<small>${esc(b.license)}</small>` : ""}`, start)}
    <div class="bk-cols"><div class="bk-main">${section("Contents", chapters)}</div>${reads.length ? `<aside class="bk-aside">${section("Read in the classes", momentsHtml(reads, urls))}</aside>` : ""}</div></article>`;
  playMoments(el);
}

// A chapter opens as the book's own pages (the scans), turned one or two at a time; the words
// alone are a tap away for searching and small screens.
const scanOf = (b, c, pg) => (b.scan && pg.img != null && pg.img !== "None" ? b.scan.replace("{id}", encodeURIComponent(c.item || b.items?.[0]?.id || "")).replace("{img}", encodeURIComponent(pg.img)) : "");
async function bookChapter(el, path, params, [slug, k], hash = "") {
  const [b, c] = await Promise.all([get(`/api/library/${slug}/book.json`), get(`/api/library/${slug}/chapter/${k}.json`)]);
  const i = b.chapters.findIndex((x) => String(x.k) === String(k)), prev = b.chapters[i - 1], next = b.chapters[i + 1];
  const name = (x) => [x.n, x.title].filter(Boolean).join(". ") || `Part ${Number(x.k) + 1}`;
  const title = name(c), pages = c.pages || [];
  document.title = `${title} · ${b.title} · CyberJudah`;
  try { localStorage.setItem(`cj-book:${slug}`, String(k)); } catch { /* nothing kept */ }
  const scans = pages.length > 0 && pages.every((pg) => scanOf(b, c, pg));
  let view = "pages"; try { view = localStorage.getItem("cj-book-view") || "pages"; } catch { /* default */ }
  if (!scans) view = "text";
  const seg = scans ? `<div class="bkr-seg" role="group" aria-label="How to read">${[["pages", "Pages"], ["text", "Text"]].map(([v, l]) => `<button type="button" data-view="${v}"${v === view ? ' aria-pressed="true"' : ' aria-pressed="false"'}>${l}</button>`).join("")}</div>` : "";
  const pick = `<label class="bkr-ch"><span class="tg-sr">Chapter</span><select aria-label="Chapter">${b.chapters.map((x) => `<option value="${esc(x.k)}"${String(x.k) === String(k) ? " selected" : ""}>${esc(name(x))}</option>`).join("")}</select></label>`;
  const chapNav = `<nav class="bk-nav" aria-label="Chapters">${prev ? `<a href="/books/${esc(slug)}/${prev.k}" rel="prev">‹ ${esc(prev.title || "Previous")}</a>` : "<span></span>"}${next ? `<a href="/books/${esc(slug)}/${next.k}" rel="next">${esc(next.title || "Next")} ›</a>` : "<span></span>"}</nav>`;
  const go = (url) => { const a = document.createElement("a"); a.href = url; el.append(a); a.click(); a.remove(); };
  const wire = () => {
    el.querySelector(".bkr-ch select")?.addEventListener("change", (e) => go(`/books/${slug}/${e.target.value}`));
    el.querySelector(".bkr-seg")?.addEventListener("click", (e) => { const v = e.target.closest("button[data-view]")?.dataset.view; if (!v || v === view) return; try { localStorage.setItem("cj-book-view", v); } catch { /* not kept */ } bookChapter(el, path, params, [slug, k], location.hash); });
  };
  if (view === "text") {
    const para = (t) => String(t || "").split(/\n\s*\n/).map((x) => x.trim()).filter(Boolean).map((x) => `<p>${esc(x)}</p>`).join("");
    el.innerHTML = `<article class="pg bk pg-note">${head("", title, `<a href="/books/${esc(slug)}">${esc(b.title)}</a>`)}<div class="bkr-bar bkr-bar-text">${pick}${seg}</div>
      <div class="pg-cols one"><div class="pg-body pg-main bk-text">${pages.map((pg) => `<section class="bk-page" id="p${esc(pg.page)}"><span class="bk-pn" aria-label="Page ${esc(pg.page)}">${esc(pg.page)}</span>${para(pg.text)}</section>`).join("")}${chapNav}</div></div></article>`;
    wire();
    readingAids(el.querySelector(".pg-note"), path.replace(/\/$/, ""), { resume: !location.hash && history.state?.y == null });
    return;
  }
  const ic = (d) => `<svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="${d}"/></svg>`;
  const small = (u) => u.replace("_w1200.", "_w120.");
  el.innerHTML = `<article class="pg bk bkr"><header class="bkr-bar">
      <button type="button" class="bkr-btn bkr-rail-btn" aria-pressed="true" aria-label="Show or hide the page list">${ic("M4 5h16v14H4zM9 5v14")}</button>
      <a class="bkr-book" href="/books/${esc(slug)}">${esc(b.title)}</a>${pick}
      <div class="bkr-turn"><button type="button" class="bkr-btn" data-turn="-1" aria-label="Previous page">${ic("m15 6-6 6 6 6")}</button>
        <label class="bkr-at">Page <input type="text" inputmode="numeric" autocomplete="off" aria-label="Go to page" size="4"><span>${b.pages ? `of ${esc(b.pages)}` : ""}</span></label>
        <button type="button" class="bkr-btn" data-turn="1" aria-label="Next page">${ic("m9 6 6 6-6 6")}</button></div>
      <div class="bkr-turn"><button type="button" class="bkr-btn" data-zoom="-1" aria-label="Smaller">${ic("M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14Zm9 3-4.35-4.35M8 11h6")}</button><span class="bkr-z" role="status">Fit</span><button type="button" class="bkr-btn" data-zoom="1" aria-label="Larger">${ic("M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14Zm9 3-4.35-4.35M8 11h6M11 8v6")}</button>
        <button type="button" class="bkr-btn bkr-full" aria-label="Full screen">${ic("M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5")}</button></div>${seg}</header>
    <div class="bkr-body"><nav class="bkr-rail" aria-label="Pages in this chapter">${pages.map((pg, n) => `<button type="button" data-n="${n}" aria-label="Page ${esc(pg.page)}"><img src="${esc(small(scanOf(b, c, pg)))}" alt="" loading="lazy" decoding="async"><span>${esc(pg.page)}</span></button>`).join("")}</nav>
    <div class="bkr-strip" tabindex="0" aria-label="${esc(title)}, pages">${pages.map((pg, n) => `<figure class="bkr-pg" id="p${esc(pg.page)}" data-page="${esc(pg.page)}"><img src="${esc(scanOf(b, c, pg))}" alt="Page ${esc(pg.page)} of ${esc(b.title)}"${n < 2 ? "" : ' loading="lazy"'} decoding="async"></figure>`).join("")}</div></div>${chapNav}</article>`;
  wire();
  el.querySelector(".bkr").exportMd = () => `# ${title}\n\n${b.title}\n\n${pages.map((pg) => `**Page ${pg.page}**\n\n${String(pg.text || "").trim()}`).join("\n\n")}`;
  const art = el.querySelector(".bkr"), strip = art.querySelector(".bkr-strip"), rail = art.querySelector(".bkr-rail"), input = art.querySelector(".bkr-at input"), zl = art.querySelector(".bkr-z"), figs = [...strip.children];
  const key = `cj-book-pg:${slug}:${k}`, ZOOMS = [0, 75, 100, 125, 150, 200];
  let z = 0;
  const cur = () => { if (z) { const top = strip.getBoundingClientRect().top + strip.clientHeight / 3; return Math.max(0, figs.findIndex((f) => f.getBoundingClientRect().bottom > top)); } return Math.round(strip.scrollLeft / (figs[0]?.offsetWidth || 1)); };
  const label = () => {
    const n = Math.min(figs.length - 1, Math.max(0, cur()));
    if (document.activeElement !== input) input.value = figs[n]?.dataset.page ?? "";
    for (const t of rail.children) t.toggleAttribute("aria-current", Number(t.dataset.n) === n);
    const on = rail.querySelector("[aria-current]"); if (on && rail.clientHeight) { const top = on.offsetTop - rail.offsetTop; if (top < rail.scrollTop || top + on.offsetHeight > rail.scrollTop + rail.clientHeight) rail.scrollTop = top - 10; }
    try { localStorage.setItem(key, String(n)); } catch { /* not kept */ }
  };
  const to = (n, smooth = true) => { const f = figs[Math.min(figs.length - 1, Math.max(0, n))]; if (!f) return; const how = smooth && !matchMedia("(prefers-reduced-motion: reduce)").matches ? "smooth" : "auto"; if (z) strip.scrollTo({ top: f.offsetTop - strip.offsetTop, behavior: how }); else strip.scrollTo({ left: f.offsetLeft - strip.offsetLeft, behavior: how }); };
  const step = () => (z ? 1 : Math.max(1, Math.round(strip.clientWidth / (figs[0]?.offsetWidth || 1))));
  const turn = (d) => { const n = cur() + d * step(); if (n < 0 && prev) return go(`/books/${slug}/${prev.k}`); if (n > figs.length - 1 && next) return go(`/books/${slug}/${next.k}`); to(n); };
  const zoom = (i) => { const n = cur(); z = Math.min(ZOOMS.length - 1, Math.max(0, i)); art.classList.toggle("zoom", z > 0); strip.style.setProperty("--bkr-z", String((ZOOMS[z] || 100) / 100)); zl.textContent = z ? `${ZOOMS[z]}%` : "Fit"; requestAnimationFrame(() => { to(n, false); label(); }); };
  art.querySelector(".bkr-bar").addEventListener("click", (e) => {
    const t = e.target.closest("[data-turn]"), zz = e.target.closest("[data-zoom]");
    if (t) turn(Number(t.dataset.turn));
    else if (zz) zoom(z + Number(zz.dataset.zoom));
    else if (e.target.closest(".bkr-rail-btn")) { const b2 = e.target.closest(".bkr-rail-btn"), on = art.classList.toggle("no-rail"); b2.setAttribute("aria-pressed", String(!on)); requestAnimationFrame(() => to(cur(), false)); }
    else if (e.target.closest(".bkr-full")) { if (document.fullscreenElement) document.exitFullscreen(); else art.requestFullscreen?.().catch(() => {}); }
  });
  rail.addEventListener("click", (e) => { const t = e.target.closest("button[data-n]"); if (t) to(Number(t.dataset.n)); });
  input.addEventListener("focus", () => input.select());
  input.addEventListener("keydown", (e) => { if (e.key !== "Enter") return; e.preventDefault(); const n = figs.findIndex((f) => f.dataset.page === input.value.trim()); if (n >= 0) { to(n); input.blur(); return; }
    const want = Number(input.value), ch = Number.isFinite(want) && b.chapters.find((x) => Number(x.page) <= want && want <= Number(x.end ?? x.page)); if (ch) go(`/books/${slug}/${ch.k}#p${want}`); else { input.blur(); label(); } });
  input.addEventListener("blur", label);
  art.addEventListener("keydown", (e) => { if (e.target === input || e.target.tagName === "SELECT") return; if (e.key === "ArrowRight" || e.key === "PageDown") { e.preventDefault(); turn(1); } else if (e.key === "ArrowLeft" || e.key === "PageUp") { e.preventDefault(); turn(-1); } });
  let tick; strip.addEventListener("scroll", () => { clearTimeout(tick); tick = setTimeout(label, 80); }, { passive: true });
  const want = hash ? figs.findIndex((f) => f.id === decodeURIComponent(hash.slice(1))) : -1;
  let kept = 0; try { kept = Number(localStorage.getItem(key)) || 0; } catch { /* none */ }
  requestAnimationFrame(() => { to(want >= 0 ? want : kept, false); label(); });
}

// ---------- catalogs: the Law, Precepts, Cases ----------
// One shape for all three: a heading with the totals, a search field that filters as you type (with a
// spoken count), a row of jump buttons to each group, then the groups in a fixed order, each a card of
// rows. Every entry and link of the index is drawn; the search only hides rows.
function catalog(el, { eyebrow, title, sub, place, groups, jump = "Jump to" }) {
  const total = groups.reduce((n, g) => n + g.rows.length, 0);
  el.innerHTML = `<article class="pg ct">${head(eyebrow, title, sub)}
    <div class="ct-tools"><label class="ct-find"><span class="tg-sr">${esc(place)}</span><svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14Zm9 3-4.35-4.35"/></svg><input type="search" placeholder="${esc(place)}" autocomplete="off" spellcheck="false"></label>
    <p class="ct-count" role="status" aria-live="polite">${esc(`${total.toLocaleString("en-US")} in all`)}</p></div>
    <nav class="ct-jump" aria-label="${esc(jump)}">${groups.map((g) => `<button type="button" data-to="${esc(g.id)}" title="${esc(g.label)}">${esc(g.short || g.label)}</button>`).join("")}</nav>
    <div class="ct-groups">${groups.map((g) => `<section class="ct-group" id="ct-${esc(g.id)}" aria-labelledby="ct-h-${esc(g.id)}"><header class="ct-head"><h2 id="ct-h-${esc(g.id)}">${g.labelHtml || esc(g.label)}</h2><span class="ct-n">${esc(g.note || String(g.rows.length))}</span></header>${g.intro ? `<p class="ct-intro">${g.intro}</p>` : ""}<ul class="ct-card${g.grid ? " ct-grid" : ""}">${g.rows.map((r) => `<li data-find="${esc(r.find.toLowerCase())}">${r.html}</li>`).join("")}</ul></section>`).join("")}</div>
    <p class="ct-none" hidden>Nothing matches. Try other words.</p></article>`;
  const input = el.querySelector(".ct-find input"), count = el.querySelector(".ct-count");
  const filter = () => {
    const words = input.value.toLowerCase().trim().split(/\s+/).filter(Boolean);
    let shown = 0;
    for (const sec of el.querySelectorAll(".ct-group")) {
      let n = 0;
      for (const li of sec.querySelectorAll("li[data-find]")) { const ok = words.every((w) => li.dataset.find.includes(w)); li.hidden = !ok; n += ok; }
      sec.hidden = !n; shown += n;
      const tag = sec.querySelector(".ct-n"); tag.dataset.all ??= tag.textContent; tag.textContent = words.length ? `${n} matching` : tag.dataset.all;
      el.querySelector(`.ct-jump [data-to="${CSS.escape(sec.id.slice(3))}"]`)?.toggleAttribute("disabled", !n);
    }
    count.textContent = words.length ? `${shown.toLocaleString("en-US")} of ${total.toLocaleString("en-US")} match` : `${total.toLocaleString("en-US")} in all`;
    el.querySelector(".ct-none").hidden = !!shown;
  };
  const stateKey = `cj-catalog:${location.pathname}`;
  try { input.value = sessionStorage.getItem(stateKey) || ""; } catch {}
  filter();
  input.addEventListener("input", () => {
    try { if (input.value) sessionStorage.setItem(stateKey, input.value); else sessionStorage.removeItem(stateKey); } catch {}
    filter();
  });
  el.querySelector(".ct-jump").addEventListener("click", (e) => {
    const b = e.target.closest("button[data-to]"); if (!b) return;
    const sec = document.getElementById(`ct-${b.dataset.to}`); if (!sec) return;
    sec.querySelector("li:not([hidden]) a")?.focus({ preventScroll: true });
    sec.scrollIntoView({ block: "start" });
  });
}

async function laws(el) {
  const idx = await get("/api/laws/index.json");
  document.title = "The Law · CyberJudah";
  const parts = idx.slice().sort((x, y) => x.n - y.n);
  const lawsIn = (p) => p.sections.reduce((n, s) => n + (s.laws || 0), 0);
  const all = parts.reduce((n, p) => n + lawsIn(p), 0), secs = parts.reduce((n, p) => n + p.sections.length, 0);
  catalog(el, {
    eyebrow: "Handbook", title: "The Law", place: "Find a topic, like tithes or the Sabbath", jump: "Parts of the law",
    sub: esc(`${parts.length} parts, ${secs} topics, ${all.toLocaleString("en-US")} laws, each with its scriptures.`),
    groups: parts.map((p) => ({
      id: `part-${p.n}`, short: String(p.n), label: `Part ${p.n}: ${p.title}`,
      labelHtml: `<a href="${esc(p.url)}"><span class="ct-part">Part ${esc(p.n)}</span>${esc(p.title)}</a>`,
      note: `${p.sections.length} topic${p.sections.length === 1 ? "" : "s"} · ${lawsIn(p)} laws`,
      rows: p.sections.map((s) => ({ find: `${s.id} ${s.title} ${p.title}`, html: `<a class="ct-row" href="${esc(s.url)}"><span class="ct-code">${esc(s.id)}</span><span class="ct-main"><b>${esc(s.title)}</b></span><span class="ct-side">${esc(`${s.laws || 0} law${s.laws === 1 ? "" : "s"}`)}</span></a>` })),
    })),
  });
  el.querySelector(".ct").classList.add("ct-law");
}

async function precepts(el) {
  const idx = await get("/api/precepts/index.json");
  document.title = "Precepts · CyberJudah";
  // A to Z by title, "The" set aside, the way an index is kept.
  const key = (t) => t.replace(/^(the|a|an)\s+/i, "").toLowerCase();
  const rows = idx.slice().sort((x, y) => key(x.title).localeCompare(key(y.title)));
  const letters = [...new Set(rows.map((r) => key(r.title).charAt(0).toUpperCase()))];
  const refs = rows.reduce((n, r) => n + (r.refs || 0), 0);
  catalog(el, {
    eyebrow: "Index", title: "Precepts", place: "Find a precept, like faith or the Sabbath", jump: "Letters",
    sub: esc(`${rows.length} precepts from A to Z, with ${refs.toLocaleString("en-US")} scriptures in all.`),
    groups: letters.map((L) => ({
      id: `l-${L}`, label: L,
      rows: rows.filter((r) => key(r.title).charAt(0).toUpperCase() === L).map((r) => ({ find: r.title, html: `<a class="ct-row" href="${esc(r.url)}"><span class="ct-main"><b>${esc(r.title)}</b></span><span class="ct-side">${esc(`${r.refs || 0} scripture${r.refs === 1 ? "" : "s"}`)}</span></a>` })),
      grid: true,
    })),
  });
  el.querySelector(".ct").classList.add("ct-precepts");
}

const VERDICT = { death: "Death", plague: "Plague", exile: "Exile", captivity: "Captivity", curse: "Curse", restitution: "Restitution", spared: "Spared", reprieve: "Reprieve", temporal: "Judged in this life", unrecorded: "Not recorded", blessed: "Blessed", deferred: "Deferred" };
async function cases(el) {
  const idx = await get("/api/cases/index.json");
  document.title = "Cases · CyberJudah";
  const all = idx.cases || [];
  const eras = [...(idx.eras || []), ...new Set(all.map((c) => c.era).filter((e) => !(idx.eras || []).includes(e)))];
  const bless = all.filter((c) => c.kind === "blessing").length;
  catalog(el, {
    eyebrow: "Judgments in the Scripture", title: "Cases", place: "Find a case by name, charge, verdict or topic", jump: "Eras",
    sub: esc(`${all.length} cases in Bible order, from the Primeval world to the Apostles: ${all.length - bless} judgments and ${bless} blessings.`),
    groups: eras.map((era) => ({
      id: `era-${era.toLowerCase().replace(/[^a-z]+/g, "-")}`, label: era,
      rows: all.filter((c) => c.era === era).sort((x, y) => String(x.code || "").localeCompare(String(y.code || ""))).map((c) => {
        const v = VERDICT[c.verdict] || c.verdict || "";
        return { find: `${c.code} ${c.name} ${c.charge} ${v} ${c.verdict} ${c.kind} ${(c.topics || []).join(" ")} ${era}`,
          html: `<a class="ct-row ct-case" href="${esc(c.url)}"><span class="ct-code">${esc(c.code || "")}</span><span class="ct-main"><b>${esc(c.name)}</b><small>${esc(c.charge || "")}</small>${c.topics?.length ? `<span class="ct-tags">${c.topics.map((t) => `<i>${esc(t)}</i>`).join("")}</span>` : ""}</span>${v ? `<span class="ct-verdict v-${esc(c.verdict)}" title="${esc(idx.verdicts?.[c.verdict] || "")}">${esc(v)}</span>` : ""}</a>` };
      }),
    })),
  });
  el.querySelector(".ct").classList.add("ct-cases");
}

// ---------- drawing a page ----------

export async function drawPage(el, url = location) {
  const path = decodeURI(url.pathname);
  const params = new URLSearchParams(url.search);
  document.getElementById("app")?.classList.remove("at-reader", "at-bible", "bb-pick");
  pageTheme(null);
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
    addExport(el);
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
    (document.querySelector(".tg.site") || document.body).append(sheet);
    sheet.addEventListener("click", (e) => { if (e.target === sheet || e.target.closest("[data-close]")) sheet.close(); else if (e.target.closest("a")) sheet.close(); });
  }
  sheet.innerHTML = `<div class="pg-sheet-in">${loading}</div>`;
  if (!sheet.open) sheet.showModal();
  try {
    const k = await get(`/api/kjv/${slug}/${ch}.json`);
    const ref = `${k.book} ${ch}${from ? `:${from}${to > from ? `-${to}` : ""}` : ""}`;
    sheet.innerHTML = `<div class="pg-sheet-in"><header class="pg-sheet-head"><span class="pg-sheet-grab" aria-hidden="true"></span><h2 id="pg-sheet-title">${esc(ref)}</h2><span class="pg-sheet-kjv">KJV</span><a class="pg-sheet-go" href="/bible/${esc(slug)}/${esc(ch)}${from ? `#v${from}` : ""}">Open chapter</a><button type="button" class="pg-sheet-x" data-close aria-label="Close">✕</button></header>
      <div class="pg-sheet-text bb-peek"></div></div>`;
    // The Bible reader itself, over the page: its text, its marks, the teaching and Strong's on a verse.
    sheet.classList.add("pg-sheet-bible");
    await bibleReader(sheet.querySelector(".bb-peek"), slug, ch, hash, true);
    if (from) sheet.querySelector(`.bb-peek #v${from}`)?.scrollIntoView({ block: "center" });
  } catch {
    sheet.innerHTML = `<div class="pg-sheet-in"><p class="pg-none">This scripture couldn't load. <button type="button" data-close>Close</button></p></div>`;
  }
  return true;
}
// On any page but the Bible's own, a scripture link opens the sheet instead of leaving.
document.addEventListener("click", (e) => {
  const a = e.target.closest?.("a[href^='/bible/']");
  if (!a || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
  if (a.closest(".pg-sheet, .pg-chapter, .pg-books, .pg-chapters, .pg-pager, .bb-nav, .bb-side, .bb-chs, .sr-top")) return;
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

// ---------- the Bible, native to the site (Bible Strong's reader, rebuilt here with our data) ----------
// A chapter reads as one flowing text. Tap a verse to select it: its actions come up, and Study shows
// what the classes taught on it, its cross-references and the Strong's of its words. The Strong's
// switch makes every word a door to its Strong's entry. Teaching cards sit under the verses taught.

const BOOK_ABBR = (name) => name;
let bibleState = { strongs: (() => { try { return localStorage.getItem("cj-strongs") === "1"; } catch { return false; } })(),
  // How the reader likes the page: text size, line spacing, teaching under the verses, a verse a line.
  prefs: (() => { try { return { size: 2, gap: 1, lines: false, just: false, theme: "auto", day: "light", night: "dark", ...JSON.parse(localStorage.getItem("cj-bible-prefs") || "{}") }; } catch { return { size: 2, gap: 1, teach: true, lines: false }; } })() };
const BB_SIZES = [16, 18, 20, 22, 25, 28], BB_GAPS = [1.55, 1.8, 2.05];
const BB_THEMES = [["auto", "Auto"], ["day", "Day"], ["night", "Night"]];
const BB_DAY = [["light", "White"], ["sepia", "Sepia"]], BB_NIGHT = [["dark", "Dark"], ["black", "Black"]];
const BB_LOOKS = ["light", "sepia", "dark", "black"];
const BB_COLORS = ["y", "g", "b", "p"];
const BB_FONTS = [["serif", "Serif", ""], ["sans", "Sans", 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif'], ["round", "Rounded", 'ui-rounded, "SF Pro Rounded", "Nunito", system-ui, sans-serif'], ["mono", "Mono", 'ui-monospace, "SF Mono", Menlo, Consolas, monospace']];
const BB_ICONS = {
  study: '<path d="M4 5a2 2 0 0 1 2-2h14v15H6a2 2 0 0 0-2 2z"/><path d="M4 20a2 2 0 0 0 2 2h14"/>',
  xref: '<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>',
  strongs: '<path d="M5 20 12 4l7 16"/><path d="M8 14h8"/>',
  note: '<path d="M5 3h10l4 4v14H5z"/><path d="M9 12h6M9 16h6"/>',
  save: '<path d="M7 3h10v18l-5-4-5 4z"/>',
  copy: '<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V6a2 2 0 0 1 2-2h8"/>',
  share: '<circle cx="18" cy="5" r="2.5"/><circle cx="6" cy="12" r="2.5"/><circle cx="18" cy="19" r="2.5"/><path d="m8.2 10.8 7.6-4.4M8.2 13.200l7.600 4.400"/>',
  all: '<rect x="4" y="4" width="16" height="16" rx="3"/><path d="m8 12 3 3 5-6"/>',
};
const actTile = (a, label) => `<button type="button" class="bb-tile" data-act="${a}"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${BB_ICONS[a]}</svg><span>${label}</span></button>`;
const notes_ = () => { try { return JSON.parse(localStorage.getItem("cj-bible-notes") || "{}"); } catch { return {}; } };
const recent_ = () => { try { return JSON.parse(localStorage.getItem("cj-bible-recent") || "[]"); } catch { return []; } };
// The look for the reader: none when it follows the device with the plain colours.
const lookOf = (f) => {
  if (!f) return "";
  const day = f.day || "light", night = f.night || "dark";
  if (f.theme === "day") return day; if (f.theme === "night") return night;
  if (day === "light" && night === "dark") return "";
  return matchMedia("(prefers-color-scheme: dark)").matches ? night : day;
};
const pageTheme = (f) => { const h = document.documentElement, t = lookOf(f); for (const x of BB_LOOKS) h.classList.toggle(`bb-th-${x}`, x === t); };
const saved_ = () => { try { return JSON.parse(localStorage.getItem("cj-bible-saved") || "[]"); } catch { return []; } };
const marked_ = () => { try { return JSON.parse(localStorage.getItem("cj-bible-marks") || "{}"); } catch { return {}; } };

// Where the words of Jesus Christ fall, by chapter and verse (scripts/build-red-letter.py).
let redLetter;
const RED_BOOKS = new Set(["matthew", "mark", "luke", "john", "acts", "1-corinthians", "2-corinthians", "1-timothy", "revelation"]);
const redFor = (slug, ch) => !RED_BOOKS.has(slug) ? Promise.resolve({}) : (redLetter ??= fetch("/red-letter.json").then((r) => r.ok ? r.json() : {}).catch(() => ({}))).then((all) => all[`${slug}/${ch}`] || {});
// The chapters with a human recording and verse timings (scripts/build-bible-audio.py); the sound itself is on cyberjudah.io.
const AUDIO_ORIGIN = "https://cyberjudah.io/api/audio";
// A whole-chapter King James reading for the 66 books (OpenBible, public domain), for chapters with no timed recording.
const OB_BOOKS = "Gen Exo Lev Num Deu Jos Jdg Rut 1Sa 2Sa 1Ki 2Ki 1Ch 2Ch Ezr Neh Est Job Psa Pro Ecc Sng Isa Jer Lam Ezk Dan Hos Jol Amo Oba Jon Mic Nam Hab Zep Hag Zec Mal Mat Mrk Luk Jhn Act Rom 1Co 2Co Gal Eph Php Col 1Th 2Th 1Ti 2Ti Tts Phm Heb Jas 1Pe 2Pe 1Jn 2Jn 3Jn Jud Rev".split(" ");
const chapterAudio = (i, ch) => i >= 0 && i < 66 ? `https://openbible.com/audio/kjv/KJV_${String(i + 1).padStart(2, "0")}_${OB_BOOKS[i]}_${String(ch).padStart(3, "0")}.mp3` : "";
let bibleAudioList;
const bibleAudio = () => (bibleAudioList ??= fetch("/bible-audio.json").then((r) => r.ok ? r.json() : {}).catch(() => ({})));
async function bibleReader(el, slug, n, hash = "", peek = false) {
  const ch = Number(n) || 1;
  const [k, bs, red] = await Promise.all([get(`/api/kjv/${slug}/${ch}.json`), allBooks(), redFor(slug, ch)]);
  const b = bs.find((x) => x.slug === slug);
  const count = b ? (b.chapters?.length ?? b.chapters) : ch;
  const i = bs.indexOf(b);
  const prev = ch > 1 ? `/bible/${slug}/${ch - 1}` : i > 0 ? `/bible/${bs[i - 1].slug}/${bs[i - 1].chapters?.length ?? bs[i - 1].chapters}` : "";
  const next = ch < count ? `/bible/${slug}/${ch + 1}` : i >= 0 && i < bs.length - 1 ? `/bible/${bs[i + 1].slug}/1` : "";
  const title = `${k.book} ${ch}`;
  if (!peek) document.title = `${title} · CyberJudah`;
  try { localStorage.setItem("cj-bible", `/bible/${slug}/${ch}`); } catch {}
  if (!peek) document.getElementById("app")?.classList.add("at-bible");

  const chev = (d) => `<svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="${d}"/></svg>`;
  // A phrase's words, the ones Jesus Christ spoke wrapped for the red colour. at counts words through the verse.
  const inRed = (runs, i) => runs.some(([a, z]) => i >= a && i <= z);
  const phrase = (w, runs, at) => {
    const ws = String(w).split(/\s+/).filter(Boolean); if (!runs?.length) { at.n += ws.length; return esc(w); }
    let out = "", open = false;
    ws.forEach((x, j) => { const r = inRed(runs, at.n + j); if (r && !open) { out += '<span class="bb-red">'; open = true; } else if (!r && open) { out = out.replace(/ $/, "") + "</span> "; open = false; } out += esc(x) + (j < ws.length - 1 ? " " : ""); });
    at.n += ws.length; return open ? out + "</span>" : out;
  };
  const words = (v) => { const runs = red[v.verse], at = { n: 0 }; return (v.words || []).map(([w, codes]) => codes?.length
    ? `<span class="bb-w" data-s="${esc(codes.join(" "))}">${phrase(w, runs, at)}</span>` : phrase(w, runs, at)).join(" "); };
  el.innerHTML = `<div class="bb${bibleState.strongs ? " bb-strongs" : ""}">
    <div class="bb-bar">
      <button type="button" class="bb-back" data-bb-back aria-label="${history.state?.results ? "Back to results" : "Back"}">${chev("m15 6-6 6 6 6")}<span>${history.state?.results ? "Results" : ""}</span></button>
      <button type="button" class="bb-pick" data-bb-pick aria-haspopup="dialog"><b>${esc(title)}</b><span>KJV</span></button>
      <button type="button" class="bb-s bb-aa" data-bb-aa aria-haspopup="dialog" aria-label="Reading settings" title="Reading settings">Aa</button>
      <button type="button" class="bb-s" data-bb-strongs aria-pressed="${bibleState.strongs}" title="Strong's on every word">S</button>
      <button type="button" class="bb-s bb-more" data-bb-more aria-haspopup="menu" aria-expanded="false" aria-label="More" title="More"><svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true" fill="currentColor"><circle cx="12" cy="5" r="1.8"/><circle cx="12" cy="12" r="1.8"/><circle cx="12" cy="19" r="1.8"/></svg></button>
      <div class="bb-menu" role="menu" hidden><button type="button" role="menuitem" data-menu="aa">Font and settings</button><button type="button" role="menuitem" data-menu="history">History</button><button type="button" role="menuitem" data-menu="mark">Add a bookmark</button><button type="button" role="menuitem" data-menu="listen">Listen to this chapter</button></div>
    </div>
    <div class="bb-cols"><article class="bb-text" lang="en">
      <header class="bb-head"><h1>${esc(k.book)}</h1><span class="bb-rule" aria-hidden="true"></span><p>Chapter ${ch}</p></header>
      <div class="bb-verses">${k.verses.map((v) => `<span class="bb-v" id="v${v.verse}" data-v="${v.verse}" tabindex="0" role="button" aria-label="Verse ${v.verse}"><sup>${v.verse}</sup> <span class="bb-t">${words(v)}</span></span><span class="bb-after" data-after="${v.verse}"></span> `).join("")}</div>
      <nav class="bb-nav">${prev ? `<a href="${prev}" data-replace class="bb-prev">${chev("m15 6-6 6 6 6")}<span>Previous</span></a>` : "<span></span>"}${next ? `<a href="${next}" data-replace class="bb-next"><span>Next</span>${chev("m9 6 6 6-6 6")}</a>` : "<span></span>"}</nav>
      <div class="bb-cited"></div>
    </article><aside class="bb-panel" aria-live="polite"><p class="bb-hint">Tap a verse to see what the classes taught on it, its cross-references and the Strong's of its words.</p></aside></div>
    ${prev ? `<a class="bb-side bb-side-l" data-replace href="${prev}" aria-label="Previous chapter">${chev("m15 6-6 6 6 6")}</a>` : ""}${next ? `<a class="bb-side bb-side-r" data-replace href="${next}" aria-label="Next chapter">${chev("m9 6 6 6-6 6")}</a>` : ""}
    <div class="bb-act" hidden><div class="bb-act-top"><b class="bb-act-ref"></b><button type="button" class="bb-act-x" data-act="clear" aria-label="Clear the selection">✕</button></div>
      <div class="bb-act-colors">${BB_COLORS.map((c) => `<button type="button" class="bb-dot bb-dot-${c}" data-act="mark" data-c="${c}" aria-label="Highlight"></button>`).join("")}<button type="button" class="bb-dot bb-dot-x" data-act="unmark" aria-label="Remove the highlight">✕</button></div>
      <div class="bb-act-row" data-row="mark" hidden>${actTile("note", "Note")}${actTile("save", "Bookmark")}</div>
      <div class="bb-act-row" data-row="study">${actTile("study", "Teaching")}${actTile("xref", "References")}${actTile("strongs", "Strong's")}</div>
      <div class="bb-act-row" data-row="share" hidden>${actTile("copy", "Copy")}${actTile("share", "Share")}${actTile("all", "Select all")}</div>
      <div class="bb-act-tabs" role="tablist">${[["mark", "Annotate"], ["study", "Study"], ["share", "Share"]].map(([g, l]) => `<button type="button" role="tab" data-grp="${g}" aria-selected="${g === "study"}">${l}</button>`).join("")}</div></div>
  </div>`;

  const root = el.querySelector(".bb");
  const panel = root.querySelector(".bb-panel");
  const act = root.querySelector(".bb-act");
  const wide = () => matchMedia("(min-width: 1024px)").matches;
  let data = null; const sel = new Set();
  const loaded = Promise.all([
    get(`/api/concordance/${slug}/${ch}.json`).catch(() => ({})),
    get(`/api/people/by-chapter/${slug}/${ch}.json`).catch(() => []),
    get(`/api/places/by-chapter/${slug}/${ch}.json`).catch(() => []),
    portraitSet(),
    get(`/api/xref/${slug}/${ch}.json`).catch(() => ({})),
  ]).then(([c, people, places, set, xref]) => (data = { c, people, places, set, xref }));

  const ref = () => { const vs = [...sel].sort((a, b) => a - b); if (!vs.length) return ""; const runs = []; for (const v of vs) { const r = runs[runs.length - 1]; if (r && v === r[1] + 1) r[1] = v; else runs.push([v, v]); } return `${k.book} ${ch}:${runs.map(([a, z]) => a === z ? a : `${a}-${z}`).join(",")}`; };
  const paint = () => {
    for (const s of root.querySelectorAll(".bb-v")) s.classList.toggle("on", sel.has(Number(s.dataset.v)));
    act.hidden = !sel.size; root.classList.toggle("bb-picking", !!sel.size); if (!peek) document.getElementById("app")?.classList.toggle("bb-pick", !!sel.size); root.querySelector(".bb-act-ref").textContent = ref();
    if (wide() && !sel.size && root._home && !panel.contains(root._home)) panel.replaceChildren(root._home);
    if (wide() && sel.size) study(Math.min(...sel));
  };
  const toggle = (v) => { if (sel.has(v)) sel.delete(v); else sel.add(v); paint(); };

  // Study: the classes' teaching, cross-references and Strong's for a verse.
  let studySheet;
  async function study(v, tab = "teach") {
    const host = wide() ? panel : (studySheet ??= sheetFor(root));
    host.innerHTML = loading;
    if (!wide() && !host.open) host.showModal();
    await loaded;
    const verse = k.verses.find((x) => x.verse === v);
    const xs = (data.xref?.[v] || []);
    const codes = [...new Set((verse?.words || []).flatMap(([, c]) => c || []))];
    const tabs = [["teach", "Teaching"], ["xref", "Cross-references"], ["strongs", "Strong's"]];
    const inner = `<header class="bb-ph"><b>${esc(k.book)} ${ch}:${v}</b>${wide() ? "" : `<button type="button" class="pg-sheet-x" data-close aria-label="Close">✕</button>`}</header>
      <p class="bb-pv">${esc(verse?.text || "")}</p>
      <div class="bb-tabs" role="tablist">${tabs.map(([id, l]) => `<button type="button" role="tab" data-tab="${id}" aria-selected="${id === tab}">${l}</button>`).join("")}</div>
      <div class="bb-pbody"></div>`;
    host.innerHTML = wide() ? inner : `<div class="pg-sheet-in bb-sheet">${inner}</div>`;
    const body = host.querySelector(".bb-pbody");
    const draw = async (t) => {
      for (const b of host.querySelectorAll("[data-tab]")) b.setAttribute("aria-selected", String(b.dataset.tab === t));
      if (t === "teach") body.innerHTML = verseDetail(data.c, data.people, data.places, v, data.set);
      else if (t === "xref") {
        if (!xs.length) { body.innerHTML = `<p class="pg-none">No cross-references for this verse.</p>`; return; }
        body.innerHTML = loading;
        const rows = await Promise.all(xs.slice(0, 30).map(async ([s, c, vv]) => { const kk = await get(`/api/kjv/${s}/${c}.json`).catch(() => null); const t = kk?.verses.find((x) => x.verse === vv); return `<a class="bb-xr" href="/bible/${esc(s)}/${c}#v${vv}"><b>${esc(kk?.book || s)} ${c}:${vv}</b><span>${esc(t?.text || "")}</span></a>`; }));
        body.innerHTML = rows.join("");
      } else {
        if (!codes.length) { body.innerHTML = `<p class="pg-none">This verse has no Strong's numbers.</p>`; return; }
        body.innerHTML = loading;
        const rows = await Promise.all(codes.map((c) => get(`/api/strongs/${c}.json`).then((s) => strongRow(s, verse)).catch(() => "")));
        body.innerHTML = rows.join("");
      }
    };
    host.querySelector(".bb-tabs").addEventListener("click", (e) => { const b = e.target.closest("[data-tab]"); if (b) draw(b.dataset.tab); });
    draw(tab);
  }
  const strongRow = (s, verse) => {
    const w = (verse?.words || []).filter(([, c]) => c?.includes(s.number)).map(([x]) => x.replace(/[.,;:!?]+$/, "")).join(", ");
    return `<div class="bb-sg"><div class="bb-sg-h"><span class="bb-sg-n">${esc(s.number)}</span><b lang="${s.language === "Greek" ? "grc" : "he"}">${esc(s.lemma)}</b><i>${esc(s.xlit)}</i></div>${w ? `<p class="bb-sg-w">“${esc(w)}”</p>` : ""}<p>${esc(s.def || "")}</p>${s.kjv ? `<p class="bb-sg-k">KJV: ${esc(s.kjv)}</p>` : ""}</div>`;
  };
  async function strongSheet(codes) {
    const host = wide() ? panel : (studySheet ??= sheetFor(root));
    host.innerHTML = loading; if (!wide() && !host.open) host.showModal();
    const rows = await Promise.all(codes.map((c) => get(`/api/strongs/${c}.json`).then((s) => strongRow(s, null)).catch(() => "")));
    const inner = `<header class="bb-ph"><b>Strong's</b>${wide() ? "" : `<button type="button" class="pg-sheet-x" data-close aria-label="Close">✕</button>`}</header><div class="bb-pbody">${rows.join("")}</div>`;
    host.innerHTML = wide() ? inner : `<div class="pg-sheet-in bb-sheet">${inner}</div>`;
  }

  root.querySelector(".bb-verses").addEventListener("click", (e) => {
    const w = e.target.closest(".bb-w");
    if (w && root.classList.contains("bb-strongs")) { strongSheet(w.dataset.s.split(" ")); return; }
    const s = e.target.closest(".bb-v"); if (s) toggle(Number(s.dataset.v));
    const card = e.target.closest(".bb-card"); if (card) study(Number(card.dataset.v));
  });
  root.querySelector(".bb-verses").addEventListener("keydown", (e) => { const s = e.target.closest(".bb-v"); if (s && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); toggle(Number(s.dataset.v)); } });
  act.addEventListener("click", async (e) => {
    const g = e.target.closest("[data-grp]");
    if (g) { for (const b of act.querySelectorAll("[data-grp]")) b.setAttribute("aria-selected", String(b === g)); for (const r of act.querySelectorAll("[data-row]")) r.hidden = r.dataset.row !== g.dataset.grp; return; }
    const hit = e.target.closest("[data-act]"), a = hit?.dataset.act; if (!a) return;
    const vs = [...sel].sort((x, y) => x - y);
    const text = `${vs.map((v) => k.verses.find((x) => x.verse === v)?.text).join(" ")}\n${ref()} KJV`;
    if (a === "study") study(vs[0]);
    else if (a === "xref" || a === "strongs") study(vs[0], a);
    else if (a === "all") { for (const v of k.verses) sel.add(v.verse); paint(); }
    else if (a === "note") noteFor(vs[0]);
    else if (a === "copy") { try { await navigator.clipboard.writeText(text); act.querySelector('[data-act="copy"] span').textContent = "Copied"; setTimeout(() => { const c = act.querySelector('[data-act="copy"] span'); if (c) c.textContent = "Copy"; }, 1500); } catch {} }
    else if (a === "mark" || a === "unmark") {
      // Highlights stay on this device, per chapter, each with its colour.
      const all = marked_(), key = `${slug}/${ch}`, has = marksOf(all[key]);
      for (const v of vs) { if (a === "unmark") delete has[v]; else has[v] = hit.dataset.c; }
      if (Object.keys(has).length) all[key] = has; else delete all[key];
      try { localStorage.setItem("cj-bible-marks", JSON.stringify(all)); } catch {}
      paintMarks(); sel.clear(); paint();
    }
    else if (a === "save") {
      // A bookmark is a verse to come back to; the list opens from the book picker.
      const list = saved_(), path = `/bible/${slug}/${ch}#v${vs[0]}`, at = list.findIndex((x) => x.path === path);
      if (at >= 0) list.splice(at, 1); else list.unshift({ path, ref: `${k.book} ${ch}:${vs[0]}`, text: String(k.verses.find((x) => x.verse === vs[0])?.text || "").slice(0, 120) });
      try { localStorage.setItem("cj-bible-saved", JSON.stringify(list.slice(0, 200))); } catch {}
      const b = act.querySelector('[data-act="save"] span'); b.textContent = at >= 0 ? "Removed" : "Saved"; setTimeout(() => { if (b.isConnected) b.textContent = "Bookmark"; }, 1400);
    }
    else if (a === "share") { const url = `${location.origin}/bible/${slug}/${ch}#v${vs[0]}`; if (navigator.share) navigator.share({ title: ref(), text, url }).catch(() => {}); else { try { await navigator.clipboard.writeText(url); } catch {} } }
    else { sel.clear(); paint(); }
  });
  root.querySelector("[data-bb-strongs]").addEventListener("click", (e) => {
    bibleState.strongs = !bibleState.strongs; try { localStorage.setItem("cj-strongs", bibleState.strongs ? "1" : "0"); } catch {}
    root.classList.toggle("bb-strongs", bibleState.strongs); e.currentTarget.setAttribute("aria-pressed", String(bibleState.strongs));
  });
  root.querySelector("[data-bb-back]").addEventListener("click", () => document.getElementById("back")?.click());
  // Older highlights were a plain list of verses: those read as yellow.
  const marksOf = (m) => Array.isArray(m) ? Object.fromEntries(m.map((v) => [v, "y"])) : { ...(m || {}) };
  const paintMarks = () => {
    const has = marksOf(marked_()[`${slug}/${ch}`]), mine = notes_()[`${slug}/${ch}`] || {};
    for (const s of root.querySelectorAll(".bb-v")) { const c = has[s.dataset.v]; s.classList.toggle("mk", !!c); for (const x of BB_COLORS) s.classList.toggle(`mk-${x}`, c === x); s.classList.toggle("noted", !!mine[s.dataset.v]); }
  };
  paintMarks();
  // A note of your own on a verse, kept on this device.
  let noteSheet;
  function noteFor(v) {
    const d = (noteSheet ??= sheetFor(root)), key = `${slug}/${ch}`;
    d.innerHTML = `<div class="pg-sheet-in bb-sheet bb-note"><header class="bb-ph"><b>Note on ${esc(k.book)} ${ch}:${v}</b><button type="button" class="pg-sheet-x" data-close aria-label="Close">✕</button></header>
      <textarea class="bb-note-t" rows="6" aria-label="Your note" placeholder="Write your note"></textarea>
      <div class="bb-note-b"><button type="button" data-note="del">Delete</button><button type="button" class="go" data-note="save">Save</button></div></div>`;
    const ta = d.querySelector("textarea"); ta.value = notes_()[key]?.[v] || "";
    if (!d.open) d.showModal(); ta.focus();
    d.onclick = (e) => {
      const b = e.target.closest("[data-note]"); if (!b) return;
      const all = notes_(), mine = all[key] || {};
      if (b.dataset.note === "save" && ta.value.trim()) mine[v] = ta.value.trim().slice(0, 4000); else delete mine[v];
      if (Object.keys(mine).length) all[key] = mine; else delete all[key];
      try { localStorage.setItem("cj-bible-notes", JSON.stringify(all)); } catch {}
      d.close(); paintMarks();
    };
  }
  if (!peek) { try { const at = `/bible/${slug}/${ch}`, list = recent_().filter((x) => x.path !== at); list.unshift({ path: at, ref: `${k.book} ${ch}` }); localStorage.setItem("cj-bible-recent", JSON.stringify(list.slice(0, 8))); } catch {} }
  // Reading settings
  const applyPrefs = () => {
    const f = bibleState.prefs;
    root.style.setProperty("--bb-fs", `${BB_SIZES[f.size] || 20}px`); root.style.setProperty("--bb-lh", String(BB_GAPS[f.gap] || 1.8));
    root.classList.toggle("bb-lines", !!f.lines); root.classList.toggle("bb-just", !!f.just); root.classList.toggle("bb-nored", f.red === false);
    const face = BB_FONTS.find(([x]) => x === f.font)?.[2]; if (face) root.style.setProperty("--bb-font", face); else root.style.removeProperty("--bb-font");
    if (!peek) pageTheme(f);
  };
  applyPrefs();
  let aaSheet;
  root.querySelector("[data-bb-aa]").addEventListener("click", () => {
    const d = (aaSheet ??= sheetFor(root)), f = bibleState.prefs;
    const draw = () => {
      d.innerHTML = `<div class="pg-sheet-in bb-sheet bb-set"><header class="bb-ph"><b>Reading</b><button type="button" class="pg-sheet-x" data-close aria-label="Close">✕</button></header>
        <div class="bb-set-row"><span>Theme</span><div class="bb-seg">${BB_THEMES.map(([x, l]) => `<button type="button" data-set="theme" data-v="${x}" aria-pressed="${(f.theme || "auto") === x}">${l}</button>`).join("")}</div></div>
        <div class="bb-set-row"><span>Day colour</span><div class="bb-swatches">${BB_DAY.map(([x, l]) => `<button type="button" class="bb-swatch bb-swatch-${x}" data-set="day" data-v="${x}" aria-pressed="${(f.day || "light") === x}" aria-label="${l}" title="${l}"></button>`).join("")}</div></div>
        <div class="bb-set-row"><span>Night colour</span><div class="bb-swatches">${BB_NIGHT.map(([x, l]) => `<button type="button" class="bb-swatch bb-swatch-${x}" data-set="night" data-v="${x}" aria-pressed="${(f.night || "dark") === x}" aria-label="${l}" title="${l}"></button>`).join("")}</div></div>
        <div class="bb-set-row bb-set-col"><span>Font</span><div class="bb-seg">${BB_FONTS.map(([x, l]) => `<button type="button" class="bb-face-${x}" data-set="font" data-v="${x}" aria-pressed="${(f.font || "serif") === x}">${l}</button>`).join("")}</div></div>
        <div class="bb-set-row"><span>Text size</span><div class="bb-step"><button type="button" data-set="size" data-d="-1" aria-label="Smaller text"${f.size <= 0 ? " disabled" : ""}>A</button><b class="bb-pct">${Math.round((BB_SIZES[f.size] || 20) / 20 * 100)}%</b><button type="button" class="big" data-set="size" data-d="1" aria-label="Larger text"${f.size >= BB_SIZES.length - 1 ? " disabled" : ""}>A</button></div></div>
        <div class="bb-set-row"><span>Line spacing</span><div class="bb-seg">${["Close", "Normal", "Open"].map((x, i) => `<button type="button" data-set="gap" data-v="${i}" aria-pressed="${f.gap === i}">${x}</button>`).join("")}</div></div>
        <div class="bb-set-row"><span>Text alignment</span><div class="bb-seg"><button type="button" data-set="just" data-v="0" aria-pressed="${!f.just}">Left</button><button type="button" data-set="just" data-v="1" aria-pressed="${!!f.just}">Justified</button></div></div>
        <div class="bb-set-row"><span>Words of Jesus Christ in red</span><div class="bb-seg"><button type="button" data-set="red" data-v="1" aria-pressed="${f.red !== false}">On</button><button type="button" data-set="red" data-v="0" aria-pressed="${f.red === false}">Off</button></div></div>
        <div class="bb-set-row"><span>Verses</span><div class="bb-seg"><button type="button" data-set="lines" data-v="0" aria-pressed="${!f.lines}">Continuous</button><button type="button" data-set="lines" data-v="1" aria-pressed="${!!f.lines}">Line by line</button></div></div></div>`;
    };
    draw(); if (!d.open) d.showModal();
    d.onclick = (e) => {
      const b = e.target.closest("[data-set]"); if (!b) return;
      const key = b.dataset.set;
      if (key === "size") f.size = Math.min(BB_SIZES.length - 1, Math.max(0, f.size + Number(b.dataset.d)));
      else if (key === "gap") f.gap = Number(b.dataset.v);
      else if (key === "theme" || key === "day" || key === "night" || key === "font") f[key] = b.dataset.v;
      else f[key] = b.dataset.v === "1";
      try { localStorage.setItem("cj-bible-prefs", JSON.stringify(f)); } catch {}
      applyPrefs(); draw(); d.querySelector(`[data-set="${key}"][aria-pressed="true"]`)?.focus();
    };
  });
  dragSheet(act, () => act, () => { sel.clear(); paint(); });
  // Press and hold a verse, then drag: every verse the finger passes joins the selection.
  let dragging = false, justDragged = false;
  {
    const box = root.querySelector(".bb-verses"); let timer = 0, anchor = 0, base = null, px = 0, py = 0;
    const at = (t) => Number(document.elementFromPoint(t.clientX, t.clientY)?.closest?.(".bb-v")?.dataset.v || 0);
    box.addEventListener("touchstart", (e) => {
      const s = e.target.closest(".bb-v"); if (!s || e.touches.length > 1) return;
      px = e.touches[0].clientX; py = e.touches[0].clientY;
      timer = setTimeout(() => { dragging = true; anchor = Number(s.dataset.v); base = new Set(sel); sel.add(anchor); paint(); navigator.vibrate?.(8); }, 380);
    }, { passive: true });
    box.addEventListener("touchmove", (e) => {
      const t = e.touches[0];
      if (!dragging) { if (Math.abs(t.clientX - px) > 10 || Math.abs(t.clientY - py) > 10) clearTimeout(timer); return; }
      e.preventDefault(); const v = at(t); if (!v) return;
      sel.clear(); for (const x of base) sel.add(x); for (let i = Math.min(anchor, v); i <= Math.max(anchor, v); i++) sel.add(i);
      for (const s of root.querySelectorAll(".bb-v")) s.classList.toggle("on", sel.has(Number(s.dataset.v)));
      root.querySelector(".bb-act-ref").textContent = ref();
    }, { passive: false });
    const done = () => { clearTimeout(timer); if (dragging) { dragging = false; justDragged = true; setTimeout(() => (justDragged = false), 400); paint(); } };
    box.addEventListener("touchend", done); box.addEventListener("touchcancel", done);
    box.addEventListener("click", (e) => { if (justDragged) { e.stopImmediatePropagation(); e.preventDefault(); } }, true);
    box.addEventListener("contextmenu", (e) => { if (dragging || justDragged) e.preventDefault(); });
  }
  if (!peek) {
    // The floating bar on a phone: previous chapter, listen, next chapter.
    const prevA = root.querySelector(".bb-prev"), nextA = root.querySelector(".bb-next"), canSpeak = "speechSynthesis" in window;
    const float = document.createElement("div"); float.className = "bb-float";
    float.innerHTML = `${prevA ? `<a href="${prevA.getAttribute("href")}" data-replace aria-label="Previous chapter">${chev("m15 6-6 6 6 6")}</a>` : "<span></span>"}${`<button type="button" data-listen ${canSpeak ? "" : "hidden"} aria-pressed="false" aria-label="Listen to this chapter"><svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 9v6h4l5 4V5L8 9z"/><path d="M16.5 8.5a5 5 0 0 1 0 7"/></svg></button>`}${nextA ? `<a href="${nextA.getAttribute("href")}" data-replace aria-label="Next chapter">${chev("m9 6 6 6-6 6")}</a>` : "<span></span>"}`;
    root.append(float);
    // Listen: the human recording where the chapter has one, verse by verse; the device's own voice elsewhere.
    let reading = 0, player = null, track = null; const whole = chapterAudio(i, ch);
    if (whole && !canSpeak) float.querySelector("[data-listen]")?.removeAttribute("hidden");
    bibleAudio().then((all) => { track = all[`${slug}/${ch}`] || null; if (track && !canSpeak) float.querySelector("[data-listen]")?.removeAttribute("hidden"); });
    const mark = (v) => { for (const s of root.querySelectorAll(".bb-v.reading")) s.classList.remove("reading"); if (v) { const s = root.querySelector(`#v${v}`); s?.classList.add("reading"); s?.scrollIntoView({ block: "center", behavior: "smooth" }); } };
    // The player bar while a recording plays: back and forward ten seconds, pause, speed, repeat, a sleep timer.
    const SPEEDS = [1, 1.25, 1.5, 2, 0.75], SLEEPS = [0, 5, 10, 15, 30];
    const ctl = { speed: Number(localStorage.getItem("cj-bible-speed")) || 1, loop: false, sleep: 0, timer: 0 };
    const bar = document.createElement("div"); bar.className = "bb-player"; bar.hidden = true; bar.setAttribute("role", "group"); bar.setAttribute("aria-label", "Listening");
    const ico = (d) => `<svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
    const drawBar = () => {
      const paused = !player || player.paused;
      bar.innerHTML = `<button type="button" data-p="back" aria-label="Back ten seconds">${ico('<path d="M3 12a9 9 0 1 0 3-6.7"/><path d="M3 4v5h5"/>')}</button>
        <button type="button" data-p="toggle" class="bb-player-main" aria-label="${paused ? "Play" : "Pause"}">${paused ? ico('<path d="M8 5v14l11-7z" fill="currentColor"/>') : ico('<path d="M8 5v14M16 5v14"/>')}</button>
        <button type="button" data-p="fwd" aria-label="Forward ten seconds">${ico('<path d="M21 12a9 9 0 1 1-3-6.7"/><path d="M21 4v5h-5"/>')}</button>
        <button type="button" data-p="speed" class="bb-player-t" aria-label="Speed">${ctl.speed}×</button>
        <button type="button" data-p="loop" aria-pressed="${ctl.loop}" aria-label="Repeat this chapter">${ico('<path d="M17 2l4 4-4 4"/><path d="M3 11V9a3 3 0 0 1 3-3h15"/><path d="M7 22l-4-4 4-4"/><path d="M21 13v2a3 3 0 0 1-3 3H3"/>')}</button>
        <button type="button" data-p="sleep" class="bb-player-t" aria-pressed="${!!ctl.sleep}" aria-label="Sleep timer">${ctl.sleep ? `${ctl.sleep}m` : ico('<path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z"/>')}</button>
        <button type="button" data-p="close" aria-label="Stop listening">${ico('<path d="M6 6l12 12M18 6 6 18"/>')}</button>`;
    };
    bar.addEventListener("click", (e) => {
      const b = e.target.closest("[data-p]"); if (!b || !player) return; const a = b.dataset.p;
      if (a === "back") player.currentTime = Math.max(0, player.currentTime - 10);
      else if (a === "fwd") player.currentTime = Math.min(player.duration || 1e9, player.currentTime + 10);
      else if (a === "toggle") { if (player.paused) player.play().catch(() => {}); else player.pause(); }
      else if (a === "speed") { ctl.speed = SPEEDS[(SPEEDS.indexOf(ctl.speed) + 1) % SPEEDS.length]; player.playbackRate = ctl.speed; localStorage.setItem("cj-bible-speed", ctl.speed); }
      else if (a === "loop") { ctl.loop = !ctl.loop; player.loop = ctl.loop; }
      else if (a === "sleep") { ctl.sleep = SLEEPS[(SLEEPS.indexOf(ctl.sleep) + 1) % SLEEPS.length]; clearTimeout(ctl.timer); if (ctl.sleep) ctl.timer = setTimeout(() => stop(), ctl.sleep * 60000); }
      else if (a === "close") { stop(); return; }
      drawBar();
    });
    root.append(bar);
    // A class video playing on the page stops while the chapter is read.
    const hushVideos = () => { for (const f of document.querySelectorAll("iframe")) { let h = ""; try { h = new URL(f.src).hostname; } catch {} if (/(^|\.)youtube(-nocookie)?\.com$/.test(h)) { try { f.contentWindow.postMessage('{"event":"command","func":"pauseVideo","args":""}', "*"); } catch {} } } };
    const stop = () => { reading = 0; clearTimeout(ctl.timer); ctl.sleep = 0; bar.hidden = true; root.classList.remove("bb-playing"); if (player) { player.pause(); player = null; } if (canSpeak) speechSynthesis.cancel(); mark(0); float.querySelector("[data-listen]")?.setAttribute("aria-pressed", "false"); };
    const say = (i) => {
      const v = k.verses[i]; if (!v || !reading || !root.isConnected) { if (canSpeak && reading) stop(); return; }
      const u = new SpeechSynthesisUtterance(v.text); u.lang = "en"; u.rate = 0.95; const turn = reading;
      u.onend = () => { if (reading === turn) say(i + 1); }; u.onerror = () => { if (reading === turn) stop(); };
      mark(v.verse); speechSynthesis.speak(u);
    };
    const play = (from) => {
      const turn = reading, timed = track, a = player = new Audio(timed ? `${AUDIO_ORIGIN}/${timed.a}` : whole), first = timed ? timed.v.find((x) => x[0] === k.verses[from]?.verse) || timed.v[0] : [0, 0];
      let at = 0;
      a.addEventListener("loadedmetadata", () => { if (first[1] > 0.5) a.currentTime = first[1]; }, { once: true });
      if (timed) a.addEventListener("timeupdate", () => { const t = a.currentTime, v = timed.v.find((x) => t >= x[1] && t < x[2]); if (v && v[0] !== at && reading === turn) { at = v[0]; mark(at); } });
      a.playbackRate = ctl.speed; a.loop = ctl.loop; hushVideos();
      for (const ev of ["play", "pause"]) a.addEventListener(ev, () => { if (player === a) drawBar(); });
      a.addEventListener("playing", () => { if (player === a) { bar.hidden = false; root.classList.add("bb-playing"); drawBar(); } }, { once: true });
      a.addEventListener("ended", () => { if (reading === turn) stop(); });
      a.addEventListener("error", () => { if (reading !== turn) return; player = null; if (timed && whole) { track = null; play(from); track = timed; } else if (canSpeak) say(from); else stop(); });   // no recording after all: the whole-chapter reading, then the device's voice
      a.play().catch(() => {});
    };
    const listen = () => { if (!canSpeak && !track && !whole) return; if (reading) { stop(); return; } reading = Date.now(); float.querySelector("[data-listen]")?.setAttribute("aria-pressed", "true"); const from = Math.max(0, sel.size ? k.verses.findIndex((x) => x.verse === Math.min(...sel)) : 0); if (track || whole) play(from); else say(from); };
    float.querySelector("[data-listen]")?.addEventListener("click", listen);
    if (canSpeak) speechSynthesis.cancel();
    addEventListener("pagehide", stop, { once: true }); addEventListener("popstate", stop, { once: true }); float.addEventListener("click", (e) => { if (e.target.closest("a")) stop(); });
    // The ⋮ menu
    const more = root.querySelector("[data-bb-more]"), menu = root.querySelector(".bb-menu");
    if (!canSpeak) bibleAudio().then((all) => { if (!all[`${slug}/${ch}`] && !chapterAudio(i, ch)) menu.querySelector('[data-menu="listen"]')?.remove(); });
    const shut = () => { menu.hidden = true; more.setAttribute("aria-expanded", "false"); };
    root.append(menu);  // out of the bar, which clips what hangs below it
    more.addEventListener("click", (e) => { e.stopPropagation(); menu.hidden = !menu.hidden; const r = more.getBoundingClientRect(); menu.style.setProperty("top", `${r.bottom + 8}px`); menu.style.setProperty("right", `${Math.max(8, innerWidth - r.right)}px`); more.setAttribute("aria-expanded", String(!menu.hidden)); if (!menu.hidden) menu.querySelector("button")?.focus(); });
    root.addEventListener("click", (e) => { if (!menu.hidden && !e.target.closest(".bb-menu")) shut(); });
    menu.addEventListener("keydown", (e) => { if (e.key === "Escape") { shut(); more.focus(); } });
    menu.addEventListener("click", (e) => {
      const m = e.target.closest("[data-menu]")?.dataset.menu; if (!m) return; shut();
      if (m === "aa") root.querySelector("[data-bb-aa]").click();
      else if (m === "history") root.querySelector("[data-bb-pick]").click();
      else if (m === "listen") listen();
      else if (m === "mark") {
        const list = saved_(), path = `/bible/${slug}/${ch}`;
        if (!list.some((x) => x.path === path)) list.unshift({ path, ref: `${k.book} ${ch}`, text: String(k.verses[0]?.text || "").slice(0, 120) });
        try { localStorage.setItem("cj-bible-saved", JSON.stringify(list.slice(0, 200))); } catch {}
        more.classList.add("done"); setTimeout(() => more.classList.remove("done"), 1200);
      }
    });
    // Left and right arrow keys turn the chapter; so does a sideways swipe on a phone.
    const turn = (d) => root.querySelector(d < 0 ? ".bb-prev" : ".bb-next")?.click();
    const onKey = (e) => {
      if (!root.isConnected) { removeEventListener("keydown", onKey); return; }
      if (e.altKey || e.metaKey || e.ctrlKey || e.shiftKey || document.querySelector("dialog[open]") || e.target.closest?.("input, textarea, select, [contenteditable]")) return;
      if (e.key === "ArrowLeft") turn(-1); else if (e.key === "ArrowRight") turn(1);
    };
    addEventListener("keydown", onKey);
    let sx = 0, sy = 0;
    const page = root.querySelector(".bb-text");
    page.addEventListener("touchstart", (e) => { sx = e.touches[0].clientX; sy = e.touches[0].clientY; }, { passive: true });
    page.addEventListener("touchend", (e) => {
      const t = e.changedTouches[0], dx = t.clientX - sx, dy = t.clientY - sy;
      if (!dragging && !justDragged && Math.abs(dx) > 90 && Math.abs(dy) < 40 && !String(getSelection?.() || "")) turn(dx > 0 ? -1 : 1);
    }, { passive: true });
  }
  root.querySelector("[data-bb-pick]").addEventListener("click", () => pickBook(root, bs, slug));

  const want = (hash || "").match(/^#v(\d+)(?:-(\d+))?$/);
  // A link to a verse opens the whole chapter there, the verse marked (not selected).
  if (want) { const a = Number(want[1]), z = Number(want[2] || want[1]); for (let v = a; v <= z; v++) root.querySelector(`#v${v}`)?.classList.add("hl"); requestAnimationFrame(() => root.querySelector(`#v${a}`)?.scrollIntoView({ block: "center" })); }

  await loaded;
  verseMarks(root, k, slug, ch, data, wide, panel, () => (studySheet ??= sheetFor(root)));
  const titles = await cardTitles();
  // Teaching cards under the verses the classes taught, Bishops first, like the app's.
  const done = new Set();
  for (const v of k.verses) {
    const t = teachingFor(data.c, v.verse);
    if (t.commentary.length || t.precepts.length || t.read.length) root.querySelector(`#v${v.verse}`)?.classList.add("taught");
    const first = t.commentary[0] || t.precepts[0]; if (!first) continue;
    const key = `${first.note?.url}|${first.verses}`; if (done.has(key)) continue; done.add(key);
    const end = Math.max(...String(first.verses || v.verse).split(/[,-]/).map(Number).filter(Boolean), v.verse);
    const slot = root.querySelector(`[data-after="${Math.min(end, k.verses.length)}"]`); if (!slot || slot.childElementCount) continue;
    const span = String(first.verses || v.verse), at = `${k.book} ${ch}:${span.replace("-", "–")}`;
    const topic = cardTopic(titles, `${slug}/${ch}`, v.verse);
    // The title: the passage's own words where a title is written for it, else the reference.
    const title = topic ? (first.ref ? `Scriptures on “${topic}”` : topic.charAt(0).toUpperCase() + topic.slice(1)) : first.ref ? `Scriptures on ${at}` : at;
    // One row for each teacher who taught it, in the order of rank.
    const rows = [], seenWho = new Set();
    for (const x of [...t.commentary, ...t.precepts].sort(byRank((y) => y.note?.teacher))) {
      const who = x.note?.teacher || ""; if (seenWho.has(who)) continue; seenWho.add(who);
      const text = x.points?.[0] || x.text || "";
      const split = /^\s*["“]?([^:"”]{6,160}?)["”]?:\s+([\s\S]+)$/.exec(text);
      const snip = x.ref?.label ? `<q class="pg-scr">${esc(x.ref.label)}</q> ${esc(text)}` : split ? `<q class="pg-scr">${esc(split[1])}</q> ${esc(split[2])}` : esc(text);
      rows.push(`<span class="bb-card-r">${who ? avatarFor(data.set, who) : ""}<span class="bb-card-t">${who ? `<b>${esc(who)}</b>` : ""}<span>${snip}</span></span></span>`);
      if (rows.length === 3) break;
    }
    slot.innerHTML = `<button type="button" class="bb-card" data-v="${v.verse}"><span class="bb-card-h">${esc(title)}${topic ? ` · ${esc(at)}` : ""}</span>${rows.join("")}</button>`;
  }
  // The cards above moved the text: bring a linked verse back into view.
  if (want) root.querySelector(`#v${want[1]}`)?.scrollIntoView({ block: "center" });
  // The chapter's notes, Bishops first.
  const seen = new Set(); const cited = [];
  for (const x of data.c.cited_by || []) { const u = x.url.split("#")[0]; if (seen.has(u)) continue; seen.add(u); cited.push(x); }
  if (cited.length) root.querySelector(".bb-cited").innerHTML = section("Notes that open this chapter", list(cited.slice(0, 40).map((x) => link(x.url, x.label, x.verses ? `Verses ${esc(x.verses)}` : ""))));
}
// ---------- the reader's verse marks, as the CyberJudah app's reader draws them ----------
// After a verse: the pictures of the classes that read it (keyed by the last verse they read), its
// laws (Handbook of the Law) and precept topics. Before its text: a small "P" where the classes lined
// up precepts with it (keyed by the first verse). All from the published chapter data and the laws
// and precepts (verse-tags/<book>.json, scripts/build-verse-tags.mjs); nothing is written here.
const VIDEO_ID = /^[A-Za-z0-9_-]{11}$/;
const versesIn = (spec) => String(spec ?? "").split(/[,;]\s*/).flatMap((part) => {
  const m = /^\s*(\d+)(?:\s*-\s*(\d+))?\s*$/.exec(part); if (!m) return [];
  const a = Number(m[1]), z = Math.min(Number(m[2] || m[1]), a + 200);
  return Array.from({ length: z - a + 1 }, (_, i) => a + i);
});
const clockSeconds = (ts) => String(ts || "").split(":").reduce((n, x) => n * 60 + (Number(x) || 0), 0);
// A class's picture: the copy data.cyberjudah.io keeps (img/classes), else YouTube's (app.js).
const thumb = (id) => `${DATA}/img/classes/${encodeURIComponent(id)}.jpg`;
const thumbImg = (id) => `<img src="${thumb(id)}" data-yt="${esc(id)}" alt="" loading="lazy">`;
let tagsP = new Map();
const verseTags = (slug) => { if (!tagsP.has(slug)) tagsP.set(slug, fetch(`/verse-tags/${slug}.json`).then((r) => (r.ok ? r.json() : null)).catch(() => null)); return tagsP.get(slug); };

// Every class that read each verse: those whose notes break it down first (Bishops first, newest
// first), then every class the transcripts find reading it aloud. One picture per class and verse.
function classesByVerse(c) {
  const out = {}, seen = new Set(), newest = (a, b) => String(b.date || "").localeCompare(String(a.date || ""));
  const moments = (c.moments || []).filter((m) => VIDEO_ID.test(m?.video || "") && Number.isFinite(m.t) && versesIn(m.verses).length)
    .sort((a, b) => rank(a.teacher) - rank(b.teacher) || newest(a, b) || a.t - b.t);
  for (const m of moments) { const end = Math.max(...versesIn(m.verses)); if (seen.has(`${end}:${m.video}`)) continue; seen.add(`${end}:${m.video}`); (out[end] ??= []).push({ ...m, title: m.label }); }
  for (const [key, list] of Object.entries(c.read || {})) {
    const v = Number(key); if (!Number.isInteger(v) || !Array.isArray(list)) continue;
    const row = (out[v] ??= []), have = new Set(row.map((m) => m.video));
    for (const r of list.slice().sort((a, b) => rank(a.teacher) - rank(b.teacher) || newest(a, b))) {
      if (!VIDEO_ID.test(r?.video || "") || !Number.isFinite(r.t) || have.has(r.video)) continue;
      have.add(r.video); row.push({ verses: String(v), title: r.title, url: r.url || "", date: r.date, video: r.video, t: r.t, ts: r.ts, teacher: r.teacher });
    }
    if (!row.length) delete out[v];
  }
  return out;
}
// The precepts lined up with each verse, by the first verse of each part (as the app keys its "P").
function preceptsByVerse(c) {
  const out = {};
  for (const x of c.precepts || []) {
    if (!x?.ref?.label || !x.note?.label) continue;
    for (const part of String(x.verses || "").split(",")) { const first = versesIn(part)[0]; if (first) (out[first] ??= []).push(x); }
  }
  return out;
}
const preceptsOn = (c, v) => (c.precepts || []).filter((x) => x?.ref?.label && x.note?.label && versesIn(x.verses).includes(v))
  .sort((a, b) => rank(a.note.teacher) - rank(b.note.teacher) || String(b.note.date || "").localeCompare(String(a.note.date || "")));

async function verseMarks(root, k, slug, ch, data, wide, panel, sheet) {
  const classes = classesByVerse(data.c), pv = preceptsByVerse(data.c);
  const tags = await verseTags(slug), onVerse = tags?.chapters?.[ch] || {};
  for (const v of k.verses) {
    const span = root.querySelector(`#v${v.verse}`); if (!span) continue;
    if (pv[v.verse]) span.querySelector(".bb-t")?.insertAdjacentHTML("beforebegin", `<button type="button" class="bb-mk bb-p" data-mk="p" data-v="${v.verse}" aria-label="Precepts for verse ${v.verse}">P</button>`);
    const bits = [];
    const cls = classes[v.verse];
    if (cls?.length) bits.push(`<button type="button" class="bb-mk bb-deck" data-mk="classes" data-v="${v.verse}" aria-label="Classes that read verse ${v.verse}">${thumbImg(cls[0].video)}</button>`);
    const keys = onVerse[v.verse] || [];
    for (const [kind, icon] of [["p:", "layers"], ["l:", "law"]]) {
      const ks = keys.filter((x) => x.startsWith(kind) && tags.tags[x]); if (!ks.length) continue;
      bits.push(`<span class="bb-tags bb-tags-${kind[0]}"><i aria-hidden="true">${kind === "l:" ? "⚖" : "◈"}</i>${ks.map((x) => `<a class="bb-mk bb-tag" href="${esc(tags.tags[x][1])}">${kind === "l:" ? "Law " : ""}${esc(tags.tags[x][0])}</a>`).join("")}</span>`);
    }
    if (bits.length) span.insertAdjacentHTML("beforeend", `<span class="bb-marks">${bits.join("")}</span>`);
  }
  inThisChapter(root, k, ch, data, classes, wide, panel, sheet);
  root.querySelector(".bb-verses").addEventListener("click", (e) => {
    const b = e.target.closest(".bb-mk"); if (!b) return;
    e.stopPropagation(); e.preventDefault();
    // A law or precept topic opens its own page, in the site.
    if (b.tagName === "A") { history.pushState({ inSite: true }, "", b.getAttribute("href")); dispatchEvent(new PopStateEvent("popstate")); scrollTo(0, 0); return; }
    const v = Number(b.dataset.v), host = wide() ? panel : sheet();
    if (b.dataset.mk === "classes") classesSheet(host, wide(), k, ch, v, classes[v] || []);
    else preceptsSheet(host, wide(), k, ch, v, preceptsOn(data.c, v));
    if (!wide() && !host.open) host.showModal();
  }, true);
}
// After the last verse, as the app ends a chapter: its people, every class that taught or read it
// (one deck: the classes with notes on it first, then those that read it aloud), and its places.
async function inThisChapter(root, k, ch, data, classes, wide, panel, sheet) {
  const seen = new Set(), all = Object.keys(classes).sort((a, b) => a - b).flatMap((v) => classes[v]).filter((m) => !seen.has(m.video) && seen.add(m.video));
  const byRankNewest = (a, b) => rank(a.teacher) - rank(b.teacher) || String(b.date || "").localeCompare(String(a.date || ""));
  const list = [...all.filter((m) => m.url && m.label).sort(byRankNewest), ...all.filter((m) => !(m.url && m.label)).sort(byRankNewest)];
  const people = data.people || [], places = data.places || [];
  if (!list.length && !people.length && !places.length) return;
  const rows = await Promise.all(places.slice(0, 30).map((p) => get(`/api/places/${p.id}.json`).catch(() => null)));
  const pins = rows.filter((r) => r?.pin).map((r) => ({ ...r.pin, name: r.name }));
  const box = document.createElement("section"); box.className = "bb-in"; box.setAttribute("aria-label", "In this chapter");
  box.innerHTML = `<div class="bb-in-h">In this chapter</div>
    ${people.length ? `<p class="pg-chips">${people.map((p) => `<a class="pg-who" href="/people/${esc(p.id)}">${avatar(data.set, p.id, p.name, 24)}${esc(p.name)}</a>`).join("")}</p>` : ""}
    ${list.length ? `<button type="button" class="bb-in-cls" data-v="0">${thumbImg(list[0].video)}<span><b>The classes on ${esc(k.book)} ${ch}</b><small>Every class that taught or read it</small></span></button>` : ""}
    ${places.length ? `${await mapMany(pins)}<p class="pg-chips">${places.map((p) => `<a class="pg-who" href="/places/${esc(p.id)}"><span class="pg-av pg-av-place s24" aria-hidden="true"></span>${esc(p.name)}</a>`).join("")}</p>` : ""}`;
  // On a wide screen the chapter's people, classes and places fill the side panel until a verse is picked.
  if (wide() && panel && !panel.querySelector(".bb-ph")) { box.classList.add("bb-in-side"); panel.replaceChildren(box); root._home = box; }
  else root.querySelector(".bb-verses").after(box);
  for (const t of box.querySelectorAll(".pg-map text[font-size]")) { t.style.setProperty("font-size", `${t.getAttribute("font-size")}px`); t.style.setProperty("stroke-width", `${Number(t.getAttribute("font-size")) / 4.4}px`); }
  box.querySelector(".bb-in-cls")?.addEventListener("click", () => {
    const host = wide() ? panel : sheet();
    classesSheet(host, wide(), k, ch, 0, list);
    if (!wide() && !host.open) host.showModal();
  });
}
const sheetFrame = (host, isWide, title, body) => {
  const inner = `<header class="bb-ph"><b>${title}</b>${isWide ? "" : `<button type="button" class="pg-sheet-x" data-close aria-label="Close">✕</button>`}</header><div class="bb-pbody">${body}</div>`;
  host.innerHTML = isWide ? inner : `<div class="pg-sheet-in bb-sheet">${inner}</div>`;
};
// Plays a class inside the sheet, at the moment given; the class's own page opens at that moment too.
// "Open the class" carries the moment the inline video has reached (seeking included), read from the
// player through the YouTube iframe API; the class page then plays on from there.
function playIn(slot, { video, t, title, url, sub }) {
  slot.hidden = false;
  const start = Math.floor(t || 0);
  slot.innerHTML = `<div class="bb-player"><iframe src="${esc(`${yt(video, start, true)}&enablejsapi=1&origin=${encodeURIComponent(location.origin)}`)}" title="${esc(title)}" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowfullscreen></iframe></div><p class="bb-play-t"><b>${esc(title)}</b><small>${sub}</small>${url ? `<a class="bb-open" href="${esc(url)}?t=${start}">Open the class</a>` : ""}</p>`;
  const f = slot.querySelector("iframe"), open = slot.querySelector(".bb-open");
  let now = start;
  const listen = () => { try { f.contentWindow.postMessage(JSON.stringify({ event: "listening", id: 1, channel: "widget" }), "*"); } catch {} };
  const onMsg = (e) => {
    if (!f.isConnected) { removeEventListener("message", onMsg); return; }
    if (e.source !== f.contentWindow || !/^https:\/\/www\.youtube(-nocookie)?\.com$/.test(e.origin)) return;
    let m; try { m = typeof e.data === "string" ? JSON.parse(e.data) : e.data; } catch { return; }
    const ct = m?.info?.currentTime; if (typeof ct === "number" && ct > 0) now = ct;
    // Keep the link on the moment too, for a new tab or a copied link.
    if (open && !open.matches(":active")) open.href = `${url}?t=${Math.floor(now)}`;
  };
  addEventListener("message", onMsg);
  f.addEventListener("load", listen);
  // Stop the inline copy so it never plays alongside the class page.
  const pause = () => { try { f.contentWindow.postMessage(JSON.stringify({ event: "command", func: "pauseVideo", args: [] }), "*"); } catch {} };
  if (open) {
    open.addEventListener("click", (e) => { pause(); if (!(e.metaKey || e.ctrlKey || e.shiftKey)) open.href = `${url}?t=${Math.floor(now)}&play=1`; else open.href = `${url}?t=${Math.floor(now)}`; }, true);
    open.addEventListener("auxclick", (e) => { if (e.button === 1) { pause(); open.href = `${url}?t=${Math.floor(now)}`; } }, true);
  }
  slot.scrollIntoView({ block: "nearest" });
}
function classesSheet(host, isWide, k, ch, v, list) {
  const row = (m, i) => `<button type="button" class="bb-cls" data-i="${i}">${thumbImg(m.video)}<span><b>${esc(String(m.title || "Class").replace(/^\s*\|\s*/, ""))}</b><small>${meta(m.teacher, day(m.date), m.ts ? `from ${m.ts}` : "")}</small></span></button>`;
  const taught = list.filter((m) => m.url && m.label), read = list.filter((m) => !(m.url && m.label));
  const body = list.length ? `<div class="bb-play" hidden></div>${taught.length ? `<h3>${v ? "Classes that taught it" : "Classes with notes on it"}</h3>${taught.map((m) => row(m, list.indexOf(m))).join("")}` : ""}${read.length ? `<h3>${taught.length ? "Also read in class" : "Read in class"}</h3>${read.map((m) => row(m, list.indexOf(m))).join("")}` : ""}`
    : `<p class="pg-none">No class has read this verse yet.</p>`;
  sheetFrame(host, isWide, `Classes · ${esc(k.book)} ${ch}${v ? `:${v}` : ""}`, body);
  host.querySelector(".bb-pbody").addEventListener("click", (e) => {
    const b = e.target.closest(".bb-cls"); if (!b) return;
    const m = list[Number(b.dataset.i)];
    for (const x of host.querySelectorAll(".bb-cls")) x.classList.toggle("on", x === b);
    playIn(host.querySelector(".bb-play"), { video: m.video, t: m.t, title: m.title, url: m.url, sub: meta(m.teacher, day(m.date), m.ts ? `from ${m.ts}` : "") });
  });
}
async function preceptsSheet(host, isWide, k, ch, v, list) {
  const verse = k.verses.find((x) => x.verse === v);
  if (!list.length) { sheetFrame(host, isWide, `Precepts · ${esc(k.book)} ${ch}:${v}`, `<p class="pg-none">No precepts have been lined up with this verse yet.</p>`); return; }
  sheetFrame(host, isWide, `Precepts · ${esc(k.book)} ${ch}:${v}`, loading);
  // Each precept: the scripture read with the verse (in full), why it goes with it, and the class.
  const texts = await Promise.all(list.map(async (x) => {
    const m = /^\/bible\/([a-z0-9-]+)\/(\d+)/.exec(x.ref.url || ""); if (!m) return "";
    const kk = await get(`/api/kjv/${m[1]}/${m[2]}.json`).catch(() => null); const vs = versesIn(x.ref.verses);
    return (kk?.verses || []).filter((y) => vs.includes(y.verse)).map((y) => `<sup>${y.verse}</sup> ${esc(y.text)}`).join(" ");
  }));
  const videos = await Promise.all(list.map((x) => get(`/api/notes${String(x.note.url).replace(/[?#].*$/, "").replace(/\/$/, "")}.json`).then((d) => d.videoId || "").catch(() => "")));
  const body = `<p class="bb-pv">${esc(verse?.text || "")}</p>` + list.map((x, i) => `<div class="bb-pc">
      <a class="pg-ref-label" href="${esc(x.ref.url)}">${esc(x.ref.label)}</a>${texts[i] ? `<p class="bb-pc-kjv">${texts[i]}</p>` : ""}
      ${x.point ? `<p class="bb-pc-pt">${esc(x.point)}</p>` : ""}${x.text ? `<p>${esc(x.text)}</p>` : ""}${x.why ? `<p>${esc(x.why)}</p>` : ""}
      ${videos[i] ? `<button type="button" class="bb-cls" data-i="${i}">${thumbImg(videos[i])}<span><b>${esc(x.note.label)}</b><small>${meta(x.note.teacher, day(x.note.date), x.ts ? `from ${x.ts}` : "")}</small></span></button><div class="bb-play" hidden></div>`
        : `<p class="pg-cite"><a class="pg-from" href="${esc(x.note.url)}${x.ts ? `?t=${clockSeconds(x.ts)}` : ""}">${esc(x.note.label)}</a> <small>${meta(x.note.teacher, day(x.note.date), x.ts)}</small></p>`}
    </div>`).join("");
  sheetFrame(host, isWide, `Precepts · ${esc(k.book)} ${ch}:${v}`, body);
  host.querySelector(".bb-pbody").addEventListener("click", (e) => {
    const b = e.target.closest(".bb-cls"); if (!b) return;
    const i = Number(b.dataset.i), x = list[i];
    playIn(b.nextElementSibling, { video: videos[i], t: clockSeconds(x.ts), title: x.note.label, url: x.note.url, sub: meta(x.note.teacher, day(x.note.date), x.ts ? `from ${x.ts}` : "") });
  });
}

// Card titles per passage (card-titles.json): the passage's own KJV words, never a paraphrase.
let titlesP;
const cardTitles = () => (titlesP ??= fetch("/card-titles.json").then((r) => (r.ok ? r.json() : {})).catch(() => ({})));
function cardTopic(titles, key, v) {
  for (const [range, t] of Object.entries(titles[key] || {})) { const [a, b] = range.split("-").map(Number); if (v >= a && v <= (b || a)) return t; }
  return "";
}
// The Bishops' photos (public/teachers, the app's headshots); other teachers, their initial.
const HEADSHOTS = new Set(["bishop-nathanyel", "bishop-yawasap", "bishop-kani"]);
function avatarFor(set, teacher) {
  const id = String(teacher).toLowerCase().trim().replace(/\s+/g, "-");
  if (HEADSHOTS.has(id)) return `<img class="pg-av s24 bb-card-av" src="/teachers/${id}.jpg" alt="" width="24" height="24" loading="lazy">`;
  return `<span class="pg-av pg-av-letter s24 bb-card-av" aria-hidden="true">${esc(initial(String(teacher).replace(/^(Bishop|Deacon|Captain|Elder)\s+/, "")))}</span>`;
}
// A sheet follows the finger: pull it down to close it, push it up to make it tall.
function dragSheet(host, inner, close) {
  let y0 = null, dy = 0, box = null;
  host.addEventListener("pointerdown", (e) => {
    box = inner(); if (!box || matchMedia("(min-width: 1024px)").matches) return;
    const top = box.getBoundingClientRect().top;
    if (e.clientY - top > 56 || e.target.closest("button, a, input, textarea")) return;
    y0 = e.clientY; dy = 0; box.style.setProperty("transition", "none"); try { host.setPointerCapture(e.pointerId); } catch {}
  });
  host.addEventListener("pointermove", (e) => { if (y0 === null) return; dy = e.clientY - y0; if (dy > 0) box.style.setProperty("translate", `0 ${dy}px`); });
  const end = () => {
    if (y0 === null) return; y0 = null;
    box.style.removeProperty("transition"); box.style.removeProperty("translate");
    if (dy > 90) close(); else if (dy < -40) box.classList.add("tall"); else if (dy > 30) box.classList.remove("tall");
  };
  host.addEventListener("pointerup", end); host.addEventListener("pointercancel", end);
  // A drag is not a tap on what lies under the finger when it lifts.
  host.addEventListener("click", (e) => { if (Math.abs(dy) > 12) { dy = 0; e.stopImmediatePropagation(); e.preventDefault(); } }, true);
}
function sheetFor(root) {
  const d = document.createElement("dialog"); d.className = "pg-sheet bb-dlg"; root.append(d);
  dragSheet(d, () => d.querySelector(".pg-sheet-in"), () => d.close());
  d.addEventListener("click", (e) => { if (e.target === d || e.target.closest("[data-close]")) d.close(); else if (e.target.closest("a")) d.close(); });
  return d;
}
let pickDlg;
function pickBook(root, bs, current) {
  pickDlg ??= (() => { const d = document.createElement("dialog"); d.className = "pg-sheet bb-pickdlg"; document.querySelector(".tg.site")?.append(d); dragSheet(d, () => d.querySelector(".pg-sheet-in"), () => d.close()); d.addEventListener("click", (e) => { if (e.target === d || e.target.closest("[data-close]")) d.close(); else if (e.target.closest("a")) d.close(); }); return d; })();
  const groups = [...new Set(bs.map((b) => b.testament))];
  const marks = saved_(), recent = recent_();
  const chapters = (bk) => { const n = bk.chapters?.length ?? bk.chapters; return `<div class="bb-chs">${Array.from({ length: n }, (_, i) => `<a href="/bible/${esc(bk.slug)}/${i + 1}" data-ch>${i + 1}</a>`).join("")}</div>`; };
  // Like the app: one row for each book, and a tap opens its chapters right under it.
  pickDlg.innerHTML = `<div class="pg-sheet-in bb-sheet"><header class="bb-ph"><b>Books</b><button type="button" class="pg-sheet-x" data-close aria-label="Close">✕</button></header>
    ${recent.length ? `<h3 class="bb-pg">Recent</h3><div class="bb-recent">${recent.map((m) => `<a href="${esc(m.path)}">${esc(m.ref)}</a>`).join("")}</div>` : ""}
    ${marks.length ? `<h3 class="bb-pg">Bookmarks</h3><div class="bb-saved">${marks.map((m) => `<a href="${esc(m.path)}"><b>${esc(m.ref)}</b><span>${esc(m.text)}</span></a>`).join("")}</div>` : ""}
    ${groups.map((g) => `<h3 class="bb-pg">${esc(g)}</h3><div class="bb-blist">${bs.filter((b) => b.testament === g).map((b) => `<div class="bb-brow${b.slug === current ? " on open" : ""}"><button type="button" data-book="${esc(b.slug)}" aria-expanded="${b.slug === current}"><span>${esc(b.book)}</span><i aria-hidden="true"></i></button>${b.slug === current ? chapters(b) : ""}</div>`).join("")}</div>`).join("")}</div>`;
  pickDlg.onclick = (e) => {
    const b = e.target.closest("[data-book]"); if (!b) return;
    const row = b.parentElement, open = !row.classList.contains("open");
    for (const r of pickDlg.querySelectorAll(".bb-brow.open")) { r.classList.remove("open"); r.querySelector("[data-book]").setAttribute("aria-expanded", "false"); r.querySelector(".bb-chs")?.remove(); }
    if (open) { row.classList.add("open"); b.setAttribute("aria-expanded", "true"); row.insertAdjacentHTML("beforeend", chapters(bs.find((x) => x.slug === b.dataset.book))); row.scrollIntoView({ block: "nearest" }); }
  };
  if (!pickDlg.open) pickDlg.showModal();
  pickDlg.querySelector(".on")?.scrollIntoView({ block: "center" });
}
