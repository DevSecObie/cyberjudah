import { liquidGlass } from "./liquid-glass.js";
import { isPage, drawPage } from "./pages.js";
// The search page. Asks /api/search (Meilisearch); when that answers 503 or fails, searches
// the Pagefind index that data.cyberjudah.io publishes, in the browser.
const DATA = "https://data.cyberjudah.io";
const KINDS = [["verse", "Scripture"], ["class", "Classes"], ["captains", "15 Min w/ The Captains"], ["study", "4 Chapters a Day"],
  ["precept", "Precepts"], ["law", "Laws"], ["case", "Cases"], ["history", "Our Hidden History"], ["encyclopedia", "Encyclopedia"]];
const LABEL = Object.fromEntries(KINDS);
const NOTES = new Set(["class", "captains", "study", "history", "encyclopedia"]);

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
// Meilisearch marks matches with \u0001…\u0002; everything else is escaped text.
const marked = (s) => esc(s).replace(/\u0001/g, "<mark>").replace(/\u0002/g, "</mark>");
// Every result opens on this site's own page (pages.js); only outside addresses leave it.
const href = (url) => String(url || "").replace(/^https?:\/\/(www\.)?cyberjudah\.io(?=\/)/, "");
const day = (d) => { if (!d) return ""; const [y, m, dd] = d.split("-").map(Number); return new Date(y, m - 1, dd).toLocaleDateString("en-US", { year: "numeric", month: "short", day: "numeric" }); };
const thumb = (video) => (video ? `${DATA}/img/classes/${encodeURIComponent(video)}.jpg` : "");

// Recent searches stay on this device only, as in the mini app (search-state.ts).
const RKEY = "cj.recent-searches";
const recentList = () => { try { const v = JSON.parse(localStorage.getItem(RKEY) || "[]"); return Array.isArray(v) ? v.filter((x) => typeof x === "string").slice(0, 8) : []; } catch { return []; } };
function saveRecent(list) { try { list.length ? localStorage.setItem(RKEY, JSON.stringify(list)) : localStorage.removeItem(RKEY); } catch {} drawRecent(); }
function remember(q) {
  const t = q.trim().replace(/\s+/g, " ").slice(0, 80); if (t.length < 2) return;
  const low = t.toLowerCase();
  saveRecent([t, ...recentList().filter((x) => { const l = x.toLowerCase(); return !(l === low || low.startsWith(l) || l.startsWith(low)); })].slice(0, 8));
}
function drawRecent() {
  const list = recentList();
  $("recent-box").hidden = !list.length;
  $("recent").innerHTML = list.map((r) => `<div class="tg-recent"><button type="button" class="go" data-q="${esc(r)}">${icon("clock", 15)}<span>${esc(r)}</span></button><button type="button" class="x" data-forget="${esc(r)}" aria-label="Remove “${esc(r)}”">${icon("close", 13)}</button></div>`).join("");
}

let state = { q: "", kind: "", page: 0, groups: [], source: "", mode: "search", sort: "", teacher: "", teachers: [] };
let seq = 0;

const ICON = {
  search: "M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14Zm9 3-4.35-4.35",
  sparkle: "M12 3c.6 4.2 2.8 6.4 7 7-4.2.6-6.4 2.8-7 7-.6-4.2-2.8-6.4-7-7 4.2-.6 6.4-2.8 7-7Z",
  chevron: "m9 6 6 6-6 6",
  check: "m5 12.5 4.5 4.5L19 7",
  clock: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Zm0-13v4l3 2",
  close: "M6 6l12 12M18 6 6 18",
  arrowUp: "M12 19V5m-6 6 6-6 6 6",
  book: "M4 5.5A2.5 2.5 0 0 1 6.5 3H20v15H6.5A2.5 2.5 0 0 0 4 20.5v-15Zm0 15A2.5 2.5 0 0 0 6.5 23H20v-5",
};
const icon = (name, size = 16, cls = "") => `<svg${cls ? ` class="${cls}"` : ""} width="${size}" height="${size}" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="${ICON[name]}"/></svg>`;
// Ask CyberJudah answers people signed in through Telegram: a question opens there, asked at once.
const ASK_APP = "https://tg.cyberjudah.io/";

// One result, in the mini app's own result markup (Instant.tsx), as a link.
function row(kind, h) {
  const meta = [h.teacher, day(h.date)].filter(Boolean).join(" · ");
  const snip = /\u0001/.test(h.snippet || "") ? `<span class="snip">${marked(h.snippet)}</span>` : "";
  if (kind === "verse") return `<a class="tg-hit" href="${esc(href(h.url))}"><b>${marked(h.title)}</b><span class="read">${marked(h.snippet || "")}</span></a>`;
  if (h.video || NOTES.has(kind)) {
    const pic = h.video ? `<span class="thumb"><img src="${esc(thumb(h.video))}" alt="" loading="lazy"></span>` : `<span class="thumb none">${icon("book", 18)}</span>`;
    return `<a class="tg-hit class" href="${esc(href(h.url))}">${pic}<span class="lines"><b>${marked(h.title)}</b>${meta ? `<small>${esc(meta)}</small>` : ""}${snip}</span></a>`;
  }
  return `<a class="tg-hit" href="${esc(href(h.url))}"><b>${marked(h.title)}</b>${h.sub ? `<small>${esc(h.sub)}</small>` : ""}${snip}</a>`;
}

// Teachers in the classes' order: Bishops Nathanyel, Yawasap, Kani, other Bishops, Deacons, Captains, others, Zakai last.
function teacherRank(t) {
  const b = ["Bishop Nathanyel", "Bishop Yawasap", "Bishop Kani"].indexOf(t);
  if (b >= 0) return b;
  if (/zakai/i.test(t)) return 9;
  return /^Bishop /.test(t) ? 4 : /^Deacon /.test(t) ? 5 : /^Captain /.test(t) ? 6 : 7;
}
const byTeacher = (a, b) => teacherRank(a) - teacherRank(b) || a.localeCompare(b);

// A reference typed as a reference ("Genesis 49:10", "1 John 3") puts that Scripture on top;
// a phrase of three words or more puts the best Scripture on top when every word is marked in it.
const REF = /^\s*([1-4]\s*)?[a-z][a-z.]+(\s+of\s+[a-z]+)?\s+\d+(\s*:\s*\d+)?/i;
function topOf(groups, q) {
  const verse = groups.find((g) => g.kind === "verse")?.hits[0];
  const words = q.toLowerCase().match(/[a-z']+/g) || [];
  const marks = (verse?.snippet || "").toLowerCase().match(/\u0001[^\u0002]*\u0002/g)?.join(" ") || "";
  if (verse && (REF.test(q) || (words.length >= 3 && words.every((w) => w.length < 3 || marks.includes(w))))) return { kind: "verse", h: verse };
  const cls = groups.find((g) => g.kind === "class")?.hits[0];
  if (cls) return { kind: "class", h: cls };
  return groups[0] ? { kind: groups[0].kind, h: groups[0].hits[0] } : null;
}

function topCard(top) {
  if (!top) return "";
  const { kind, h } = top;
  if (kind === "verse") return `<a class="tg-ref sr-top" href="${esc(href(h.url))}"><span class="tg-ref-head">${marked(h.title)} <em>KJV</em></span><span class="tg-ref-text">${marked(h.snippet || "")}</span><span class="tg-ref-go">Read the chapter ${icon("chevron", 14)}</span></a>`;
  const meta = [h.teacher, day(h.date)].filter(Boolean).join(" · ");
  const snip = /\u0001/.test(h.snippet || "") ? `<span class="snip">${marked(h.snippet)}</span>` : "";
  return `<a class="tg-ref sr-top cls" href="${esc(href(h.url))}">${h.video ? `<span class="pic"><img src="${esc(thumb(h.video))}" alt="" loading="lazy"></span>` : ""}<span class="tg-ref-head">${esc(LABEL[kind] || "Top result")}</span><b>${marked(h.title)}</b>${meta ? `<small>${esc(meta)}</small>` : ""}${snip}<span class="tg-ref-go">Read the class notes ${icon("chevron", 14)}</span></a>`;
}

function rail(groups, kind, teachers) {
  const kinds = [["", "Everything"], ...KINDS.filter(([k]) => kind === k || groups.some((g) => g.kind === k))];
  let html = `<div class="tg-header">Show</div><div class="tg-section">${kinds.map(([k, l]) =>
    `<button type="button" class="tg-row tap" data-kind="${k}" aria-pressed="${k === kind}"><span class="uv-radio" aria-hidden="true"></span><span class="tg-row-text">${esc(l)}</span>${k === kind ? `<span class="tg-check">${icon("check", 16)}</span>` : ""}</button>`).join("")}</div>`;
  const shown = state.allTeachers ? teachers : teachers.slice(0, 10);
  if (state.teacher && !shown.includes(state.teacher)) shown.push(state.teacher);
  if (teachers.length) html += `<div class="tg-header">Teacher</div><div class="tg-section">${["", ...shown].map((t) =>
    `<button type="button" class="tg-row tap" data-teacher="${esc(t)}" aria-pressed="${t === state.teacher}"><span class="uv-radio" aria-hidden="true"></span><span class="tg-row-text">${esc(t || "Every teacher")}</span>${t === state.teacher ? `<span class="tg-check">${icon("check", 16)}</span>` : ""}</button>`).join("")}</div>${teachers.length > shown.length ? `<button type="button" class="tg-instant-more" data-all-teachers="1">Show every teacher</button>` : ""}`;
  return html;
}

// The AI chat box: answers on the page from the library (POST /api/ask), in the mini app's own
// question and answer look. The conversation stays while the results change around it.
const chat = { turns: [], busy: false };
const b64url = (t) => btoa(String.fromCharCode(...new TextEncoder().encode(t))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const askLink = (question) => `${ASK_APP}?startapp=${b64url(question.slice(0, 300))}`;

// A small, safe Markdown: the text is escaped first, then quotes, headings, lists, bold and [n] citations.
function md(text, sources) {
  const cite = (n) => { const s = sources?.find((x) => x.n === Number(n)); return s ? `<a class="cite" href="${esc(href(s.url))}" title="${esc(s.title)}">${n}</a>` : ""; };
  const inline = (t) => esc(t).replace(/\*\*([^*]+)\*\*/g, "<b>$1</b>").replace(/\[(\d{1,2})\]/g, (_, n) => cite(n));
  const out = []; let list = null;
  const close = () => { if (list) { out.push(`</${list}>`); list = null; } };
  for (const raw of text.split("\n")) {
    const line = raw.trimEnd();
    let m;
    if (!line.trim()) { close(); continue; }
    if ((m = /^>\s?(.*)$/.exec(line))) { close(); out.push(`<blockquote>${inline(m[1])}</blockquote>`); continue; }
    if ((m = /^#{1,4}\s+(.*)$/.exec(line))) { close(); out.push(`<h4>${inline(m[1])}</h4>`); continue; }
    if ((m = /^\s*[-*]\s+(.*)$/.exec(line))) { if (list !== "ul") { close(); out.push("<ul>"); list = "ul"; } out.push(`<li>${inline(m[1])}</li>`); continue; }
    if ((m = /^\s*\d+[.)]\s+(.*)$/.exec(line))) { if (list !== "ol") { close(); out.push("<ol>"); list = "ol"; } out.push(`<li>${inline(m[1])}</li>`); continue; }
    close(); out.push(`<p>${inline(line)}</p>`);
  }
  close();
  return out.join("");
}
function splitFollowups(text) {
  const m = /\n?[ \t]*\**Follow-ups:\**[ \t]*(.*)\s*$/i.exec(text);
  if (!m) return { answer: text, followups: [] };
  return { answer: text.slice(0, m.index), followups: m[1].split("|").map((x) => x.replace(/^[\s*"-]+|[\s*"]+$/g, "").trim()).filter((x) => x.length > 3).slice(0, 3) };
}
const SAY = {
  slow: "That's several questions in a minute. Ask again shortly.",
  full: "Today's answers here are used up. CyberJudah on Telegram answers any time.",
  default: "CyberJudah AI can't answer right now. Try again shortly, or ask CyberJudah on Telegram.",
};

function turnHtml(t, i) {
  const { answer, followups } = splitFollowups(t.a || "");
  const body = t.error ? `<p class="tg-error">${esc(SAY[t.error] || SAY.default)} <a href="${esc(askLink(t.q))}" target="_blank" rel="noopener">Open in Telegram</a></p>`
    : answer ? `<div class="prose">${md(answer, t.sources)}</div>` : `<div class="uv-dots" role="status" aria-label="Loading"><i></i><i></i><i></i><i></i><i></i></div>`;
  const used = t.done && !t.error ? (t.sources || []).filter((s) => new RegExp(`\\[${s.n}\\]`).test(t.a)) : [];
  const srcs = used.length ? `<ol class="sr-srcs">${used.map((s) => `<li value="${s.n}"><a href="${esc(href(s.url))}">${esc(s.title)}</a>${s.teacher ? ` <small>${esc(s.teacher)}</small>` : ""}</li>`).join("")}</ol>` : "";
  const next = t.done && followups.length && i === chat.turns.length - 1 ? `<div class="sr-chat-ideas">${followups.map((f) => `<button type="button" data-ask="${esc(f)}" data-send="1">${esc(f)}</button>`).join("")}</div>` : "";
  return `<div class="tg-q"><div>${esc(t.q)}</div></div><div class="sr-ans" id="ans-${i}">${body}${srcs}</div>${next}`;
}

function chatBox(q) {
  const ideas = chat.turns.length ? [] : q ? [`What did the classes teach about ${q}?`, `Where is ${q} in Scripture?`] : [];
  return `<section class="sr-chat" aria-label="CyberJudah AI">
    <div class="tg-a-head"><img src="/lion.webp" alt=""><b>CyberJudah AI</b><span>from the classes</span></div>
    ${chat.turns.length ? `<div class="sr-chat-log" aria-live="polite">${chat.turns.map(turnHtml).join("")}</div>` : `<p class="sr-chat-hint">Ask a question in your own words. The answer quotes the classes, with a link to each source.</p>`}
    ${ideas.length ? `<div class="sr-chat-ideas">${ideas.map((t) => `<button type="button" data-ask="${esc(t)}">${esc(t)}</button>`).join("")}</div>` : ""}
    <form class="pb sr-chat-input${chat.busy ? " busy" : ""}"><textarea aria-label="CyberJudah AI" rows="1" placeholder="${chat.turns.length ? "Type a follow-up…" : "Type a question…"}" maxlength="300"></textarea>
      <div class="pb-actions"><span class="pb-tip"><kbd>Enter</kbd> to ask <span class="pb-bar" aria-hidden="true"></span> <kbd>Shift</kbd> + <kbd>Enter</kbd> new line</span>
      <button type="submit" class="pb-send" aria-label="${chat.busy ? "Answering" : "Ask"}"${chat.busy ? " disabled" : ""}>${chat.busy ? `<span class="pb-stop" aria-hidden="true"></span>` : icon("arrowUp", 16)}</button></div></form>
  </section>`;
}
function drawChat() {
  for (const el of document.querySelectorAll("[data-chat]")) {
    const keep = el.querySelector("textarea")?.value || "";
    el.innerHTML = chatBox(state.q);
    el.querySelector("textarea").value = keep;
    const log = el.querySelector(".sr-chat-log"); if (log) log.scrollTop = log.scrollHeight;
  }
}

async function sendAsk(question) {
  const q = question.trim().slice(0, 300);
  if (!q || chat.busy) return;
  const history = chat.turns.filter((t) => t.done && !t.error).map((t) => ({ q: t.q, a: splitFollowups(t.a).answer }));
  const turn = { q, a: "", sources: [], done: false };
  chat.turns.push(turn); chat.busy = true; drawChat();
  try {
    const res = await fetch("/api/ask", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ q, history }) });
    if (!res.ok) { turn.error = (await res.json().catch(() => ({}))).error || "default"; return; }
    const reader = res.body.getReader(), dec = new TextDecoder(); let buf = "", last = 0;
    for (;;) {
      const { value, done } = await reader.read(); if (done) break;
      buf += dec.decode(value, { stream: true });
      const lines = buf.split("\n"); buf = lines.pop();
      for (const l of lines) { if (!l) continue; const m = JSON.parse(l); if (m.sources) turn.sources = m.sources; if (m.t) turn.a += m.t; }
      if (Date.now() - last > 120) { last = Date.now(); drawChat(); }
    }
    if (!turn.a.trim()) turn.error = "default";
  } catch { turn.error = "default"; }
  finally { turn.done = true; chat.busy = false; drawChat(); }
}

function render() {
  const { groups, kind, q } = state;
  const box = $("results");
  const ask = `<a class="tg-instant-ask" href="/" data-ask-instead><span class="tile">${icon("sparkle")}</span><span><b>Ask AI instead</b><small>${esc(q)}</small></span>${icon("chevron", 16, "chev")}</a>`;
  if (!groups.length) { box.innerHTML = `<div class="sr${kind && NOTES.has(kind) ? " cards" : ""}"><div class="sr-main">${ask}<div class="tg-empty">${icon("search", 26)}<span>Nothing in the library matches “${esc(q)}”${kind ? ` in ${esc(LABEL[kind] || kind)}` : ""}${state.teacher ? ` from ${esc(state.teacher)}` : ""}. Try Ask AI.</span></div></div></div>`; return; }
  const teachers = (state.teachers = state.teacher && state.teachers.length ? state.teachers : kind === "class" || !kind ? [...new Set([...(groups.find((g) => g.kind === "class")?.teachers || []), ...(state.teacher ? [state.teacher] : [])])].sort(byTeacher) : []);
  const top = kind ? null : topOf(groups, q);
  const chips = [["", "All"], ...KINDS.filter(([k]) => kind === k || groups.some((g) => g.kind === k))];
  let main = `<div class="sr-phone">${ask}${topCard(top)}</div>`;
  main += `<div class="tg-chips tg-search-kinds sr-phone" role="group" aria-label="Limit the results to">${chips.map(([k, l]) => `<button type="button" data-kind="${k}" class="${k === kind ? "on" : ""}" aria-pressed="${k === kind}">${esc(l)}</button>`).join("")}</div>`;
  if (kind && NOTES.has(kind)) {
    if (kind === "class" && teachers.length) main += `<div class="tg-chips tg-search-kinds sr-phone" role="group" aria-label="Teacher">${["", ...teachers].map((t) => `<button type="button" data-teacher="${esc(t)}" class="${t === state.teacher ? "on" : ""}" aria-pressed="${t === state.teacher}">${esc(t || "Every teacher")}</button>`).join("")}</div>`;
  }
  for (const g of groups) {
    const title = g.label || LABEL[g.kind] || g.kind;
    const hits = top && g.kind === top.kind ? g.hits.filter((h) => h !== top.h) : g.hits;
    if (!hits.length) continue;
    const all = !kind && g.total > g.hits.length ? `<button type="button" class="uv-more" data-kind="${g.kind}">See all<svg class="arrow first" viewBox="0 0 24 24" aria-hidden="true"><path d="M16.17 11 10.8 5.64l1.42-1.42L20 12l-7.78 7.78-1.42-1.42L16.17 13H4v-2h12.17Z"/></svg><svg class="arrow second" viewBox="0 0 24 24" aria-hidden="true"><path d="M16.17 11 10.8 5.64l1.42-1.42L20 12l-7.78 7.78-1.42-1.42L16.17 13H4v-2h12.17Z"/></svg><svg class="arrow third" viewBox="0 0 24 24" aria-hidden="true"><path d="M16.17 11 10.8 5.64l1.42-1.42L20 12l-7.78 7.78-1.42-1.42L16.17 13H4v-2h12.17Z"/></svg></button>`
      : kind && NOTES.has(kind) ? `<label class="sr-sort">Sort <select id="sort" aria-label="Sort"><option value=""${state.sort ? "" : " selected"}>Best match</option><option value="new"${state.sort ? " selected" : ""}>Newest</option></select></label>` : "";
    main += `<section class="tg-instant-group g-${g.kind}"><div class="tg-header tg-header-row"><span>${esc(title)}</span>${all}</div><div class="tg-section">${hits.map((h) => row(g.kind, h)).join("")}</div>`;
    if (kind && g.total > (state.page + 1) * 20) main += `<button type="button" class="tg-instant-more" data-page="${state.page + 1}">Show more</button>`;
    main += `</section>`;
  }
  if (state.source === "pagefind") main += `<p class="tg-foot tg-note-backup">The backup search is answering. Results are fuller when the main search is back.</p>`;
  const side = `<div class="sr-desk"><div data-chat>${chatBox(q)}</div>${topCard(top)}</div>`;
  box.innerHTML = `<div class="sr${kind && NOTES.has(kind) ? " cards" : ""}"><aside class="sr-rail sr-desk" aria-label="Filters">${rail(groups, kind, teachers)}</aside><div class="sr-main">${main}</div><aside class="sr-side" aria-label="Top result">${side}</aside></div>`;
}

const params = () => ({ q: state.q, ...(state.kind ? { kind: state.kind } : {}), ...(state.teacher ? { teacher: state.teacher } : {}), ...(state.sort ? { sort: state.sort } : {}) });
async function viaServer(q, kind, page) {
  const res = await fetch(`/api/search?${new URLSearchParams({ ...params(), ...(page ? { page } : {}) })}`);
  if (!res.ok) throw new Error(String(res.status));
  return (await res.json()).groups;
}

let pf;
async function viaPagefind(q, kind) {
  pf ??= import(`${DATA}/pagefind/pagefind.js`).then(async (m) => { await m.options({ baseUrl: "/" }); return m; });
  const m = await pf;
  const kinds = kind ? KINDS.filter(([k]) => k === kind) : KINDS;
  const found = await Promise.all(kinds.map(([k]) => m.search(q, { filters: { kind: k } })));
  const groups = [];
  for (let i = 0; i < kinds.length; i++) {
    const r = found[i]; if (!r?.results.length) continue;
    const take = kind ? 20 : 4;
    const data = await Promise.all(r.results.slice(0, take).map((x) => x.data()));
    groups.push({ kind: kinds[i][0], label: kinds[i][1], total: r.results.length, hits: data.map((d) => ({
      title: d.meta.title || d.url, url: d.url.replace(/^https?:\/\/[^/]+/, "").replace(/\.html$/, ""), sub: d.meta.sub || "",
      // Pagefind's excerpt marks matches with <mark>; keep only that, as text markers.
      snippet: (d.excerpt || "").replace(/<mark>/g, "\u0001").replace(/<\/mark>/g, "\u0002").replace(/<[^>]*>/g, "") })) });
  }
  return groups;
}

async function run(push = true) {
  const { q, kind, page } = state;
  const mine = ++seq;
  if (!q) { show("home"); if (push) history[location.pathname === "/" ? "replaceState" : "pushState"](null, "", "/"); return; }
  show("results");
  if (!state.page && !state.groups.length) $("results").innerHTML = `<div class="sr"><div class="sr-main sr-wait"><div class="uv-dots" role="status" aria-label="Searching"><i></i><i></i><i></i><i></i><i></i></div></div></div>`;
  if (push) history[location.pathname === "/" ? "replaceState" : "pushState"](null, "", `/?${new URLSearchParams(params())}`);
  let groups, source = "server";
  try { groups = await viaServer(q, kind, page); }
  catch { source = "pagefind"; try { groups = await viaPagefind(q, kind); } catch { groups = []; } }
  if (mine !== seq) return;
  state.groups = page ? mergePage(groups) : groups; state.source = source;
  render();
}
const mergePage = (groups) => (state.groups.length && groups.length ? [{ ...groups[0], hits: [...state.groups[0].hits, ...groups[0].hits] }] : groups);

function show(view) {
  if (view !== "page" && $("page")) $("page").hidden = true;
  $("app").classList.toggle("at-page", view === "page");
  if (view === "page") { $("app").classList.remove("at-home"); for (const id of ["home", "results", "ask"]) $(id).hidden = true; $("page").hidden = false; return; }
  $("app").classList.toggle("at-home", view === "home" || state.mode === "ask");
  $("home").hidden = view !== "home" || state.mode !== "search";
  $("results").hidden = view !== "results" || state.mode !== "search";
  $("ask").hidden = state.mode !== "ask";
}

function setMode(mode) {
  state.mode = mode;
  $("mode-search").setAttribute("aria-selected", mode === "search");
  $("mode-ask").setAttribute("aria-selected", mode === "ask");
  $("mode-search").classList.toggle("on", mode === "search");
  $("mode-ask").classList.toggle("on", mode === "ask");
  $("seg").classList.toggle("ask", mode === "ask");
  $("q").placeholder = "Search the library";
  if (mode === "ask") drawChat();
  show(state.q ? "results" : "home");
}

let timer;
$("q").addEventListener("input", () => {
  clearTimeout(timer);
  timer = setTimeout(() => { if (state.mode !== "search") return; state.q = $("q").value.trim(); state.kind = ""; state.teacher = ""; state.sort = ""; state.page = 0; run(); }, 180);
});
$("form").addEventListener("submit", (e) => {
  e.preventDefault();
  remember($("q").value);
  clearTimeout(timer); state.q = $("q").value.trim(); state.kind = ""; state.teacher = ""; state.sort = ""; state.page = 0; run(); $("q").blur();
});
$("mode-search").addEventListener("click", () => setMode("search"));
$("mode-ask").addEventListener("click", () => setMode("ask"));
const pick = (e) => { const f = e.target.closest("button[data-forget]"); if (f) { saveRecent(recentList().filter((x) => x !== f.dataset.forget)); return; }
  const b = e.target.closest("button[data-q]"); if (!b) return; const q = b.dataset.q; remember(q); $("q").value = q; state = { ...state, q, kind: "", teacher: "", sort: "", page: 0 }; run(); };
$("recent").addEventListener("click", pick);
$("recent-clear").addEventListener("click", () => saveRecent([]));
// A result opened or a search sent keeps the search; "/" goes to the field, Escape clears it.
// The chat box lives in the results (wide screens) and in Ask AI mode: one set of handlers for both.
document.addEventListener("input", (e) => { const t = e.target.closest?.(".sr-chat-input textarea"); if (!t) return; t.style.height = "auto"; t.style.height = Math.min(t.scrollHeight, 200) + "px"; t.form.classList.toggle("has", !!t.value.trim()); });
document.addEventListener("submit", (e) => { const f = e.target.closest(".sr-chat-input"); if (!f) return; e.preventDefault(); const t = f.querySelector("textarea"); const v = t.value; t.value = ""; sendAsk(v); });
document.addEventListener("keydown", (e) => { const t = e.target.closest?.(".sr-chat-input textarea"); if (t && e.key === "Enter" && !e.shiftKey) { e.preventDefault(); const v = t.value; t.value = ""; sendAsk(v); } });
document.addEventListener("click", (e) => { const b = e.target.closest(".sr-chat button[data-ask]"); if (!b) return; if (b.dataset.send) { sendAsk(b.dataset.ask); return; } const t = b.closest(".sr-chat").querySelector("textarea"); t.value = b.dataset.ask; t.dispatchEvent(new Event("input", { bubbles: true })); t.focus(); });
$("results").addEventListener("change", (e) => { if (e.target.id !== "sort") return; state.sort = e.target.value; state.page = 0; state.groups = []; run(); });
$("results").addEventListener("click", (e) => { if (e.target.closest("a.tg-hit, a.tg-ref")) remember(state.q); });
document.addEventListener("keydown", (e) => {
  if (e.key === "/" && document.activeElement !== $("q") && !e.metaKey && !e.ctrlKey) { e.preventDefault(); $("q").focus(); }
  else if (e.key === "Escape" && document.activeElement === $("q") && $("q").value) { $("q").value = ""; state.q = ""; run(); }
});
drawRecent();
$("results").addEventListener("click", (e) => {
  if (e.target.closest("button[data-all-teachers]")) { state.allTeachers = true; render(); return; }
  const b = e.target.closest("button[data-kind], button[data-page], button[data-teacher], button[data-sort]"); if (!b) return;
  if (b.dataset.page) { state.page = Number(b.dataset.page); run(false); return; }
  if (b.dataset.sort !== undefined) state.sort = b.dataset.sort;
  else if (b.dataset.teacher !== undefined) { state.teacher = b.dataset.teacher; state.kind = "class"; }
  else { state.kind = b.dataset.kind || ""; state.teacher = ""; state.sort = ""; }
  state.page = 0; state.groups = []; run(); $("main").scrollTo({ top: 0 });
});

fetch(`${DATA}/api/stats.json`).then((r) => r.json()).then((s) => {
  $("latest").innerHTML = (s.recent || []).filter((n) => n.kind === "class").slice(0, 4).map((n) =>
    `<a class="tg-hit class" href="${esc(href(n.url))}">${n.thumb ? `<span class="thumb"><img src="${esc(DATA + n.thumb)}" alt="" loading="lazy"></span>` : `<span class="thumb none">${icon("book", 18)}</span>`}<span class="lines"><b>${esc(n.title)}</b><small>${esc([n.teacher, day(n.date)].filter(Boolean).join(" · "))}</small></span></a>`).join("");
}).catch(() => { $("latest").parentElement.hidden = true; });

// A missing thumbnail is dropped (CSP allows no inline handlers).
document.addEventListener("error", (e) => { if (e.target instanceof HTMLImageElement) e.target.remove(); }, true);

// One page app: the search, Ask AI, and a page for every result, moving between them without a reload.
function route() {
  if (isPage(location.pathname)) {
    if (state.mode !== "search") setMode("search");
    show("page");
    drawPage($("page"));
    return;
  }
  document.title = "CyberJudah · Search";
  const start = new URLSearchParams(location.search);
  state.q = (start.get("q") || "").trim(); state.kind = start.get("kind") || ""; state.teacher = start.get("teacher") || ""; state.sort = start.get("sort") === "new" ? "new" : ""; state.page = 0; state.groups = [];
  $("q").value = state.q;
  if (state.q) run(false); else show("home");
}
document.addEventListener("click", (e) => {
  const a = e.target.closest("a[href]");
  if (!a || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || a.target === "_blank") return;
  if (a.hasAttribute("data-ask-instead")) { e.preventDefault(); const q = state.q; setMode("ask"); if (q) sendAsk(q); return; }
  const u = new URL(a.href, location.href);
  if (u.origin !== location.origin || !(isPage(u.pathname) || u.pathname === "/")) return;
  e.preventDefault();
  if (u.pathname === location.pathname && u.search === location.search && u.hash) { history.pushState(null, "", u); route(); return; }
  history.pushState(null, "", u);
  route();
});
addEventListener("popstate", route);
route();
liquidGlass();
