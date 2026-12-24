import { isPage, drawPage, panelFor, nameSuggestions, warmNames, homeShelf, homeExample } from "./pages.js";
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
  pin: "M12 21s-7-6.2-7-11.5A7 7 0 0 1 19 9.5C19 14.8 12 21 12 21Zm0-9a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5Z",
  globe: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Zm-9-9h18M12 3c2.5 2.6 3.8 5.6 3.8 9s-1.3 6.4-3.8 9c-2.5-2.6-3.8-5.6-3.8-9S9.5 5.6 12 3Z",
  arrowUpRight: "M7 17 17 7M8 7h9v9",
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

// "Genesis 1:1" finds Genesis 1:1, not 1:10-1:19 too: when the query names a verse or a range,
// only those verses stay in the Scripture results (the chapter is one tap away).
function exactRef(q) {
  const m = /^\s*((?:[1-4]\s*)?[a-z][a-z. ]*?)\s+(\d+)\s*:\s*(\d+)(?:\s*-\s*(\d+))?\s*$/i.exec(q);
  if (!m) return null;
  return { book: m[1].replace(/\s+/g, " ").trim().toLowerCase(), ch: Number(m[2]), from: Number(m[3]), to: Number(m[4] || m[3]) };
}
function onlyExact(groups, q) {
  const r = exactRef(q); if (!r) return groups;
  return groups.map((g) => {
    if (g.kind !== "verse") return g;
    const keep = g.hits.filter((h) => { const t = /^(.*\S)\s+(\d+):(\d+)$/.exec(plain(h.title)); return t && t[1].toLowerCase() === r.book && Number(t[2]) === r.ch && Number(t[3]) >= r.from && Number(t[3]) <= r.to; });
    return keep.length ? { ...g, hits: keep, total: keep.length, exact: true } : g;
  });
}

// A misspelt word ("Mosis") is matched by the search as the word it meant ("Moses"): the words the
// results mark show it. The page says so, and the person panel and AI prompts use the correction.
function lev(a, b) {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return d[a.length][b.length];
}
function correctionOf(q, groups) {
  const seen = new Map();
  for (const g of groups) for (const h of g.hits.slice(0, 4)) for (const m of `${h.title} ${h.snippet || ""}`.matchAll(/\u0001([^\u0002]+)\u0002/g)) {
    for (const w of m[1].toLowerCase().match(/[a-z']+/g) || []) seen.set(w, (seen.get(w) || 0) + 1);
  }
  let changed = false;
  const out = q.replace(/[A-Za-z']{3,}/g, (w) => {
    const low = w.toLowerCase(); if (seen.has(low)) return w;
    let best = "", n = 0;
    for (const [t, c] of seen) { if (t.length < 3 || Math.abs(t.length - low.length) > 2) continue; const d = lev(low, t); if (d <= (low.length > 5 ? 2 : 1) && c > n) { best = t; n = c; } }
    if (!best) return w;
    changed = true;
    return w[0] === w[0].toUpperCase() ? best[0].toUpperCase() + best.slice(1) : best;
  });
  return changed && out.toLowerCase() !== q.toLowerCase() ? out : "";
}
const meant = () => state.fixed || state.q;

function topCard(top) {
  if (!top) return "";
  const { kind, h } = top;
  if (kind === "verse") return `<a class="tg-ref sr-top" href="${esc(href(h.url))}"><span class="tg-ref-head">${marked(h.title)} <em>KJV</em></span> <span class="tg-ref-text">${marked(h.snippet || "")}</span> <span class="tg-ref-go">Read the whole chapter ${icon("chevron", 14)}</span></a>`;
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
// One conversation for the whole library, and one for each class asked about on its page.
const library = { turns: [], busy: false };
let chat = library;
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
  const srcs = used.length ? `<div class="sr-srcs-h">Sources</div><ol class="sr-srcs">${used.map((s) => `<li><a href="${esc(href(s.url))}"><span class="sr-srcs-n">${s.n}</span><span class="sr-srcs-t"><b>${esc(s.title)}</b>${s.teacher ? `<small>${esc(s.teacher)}</small>` : ""}</span></a></li>`).join("")}</ol>` : "";
  const next = t.done && followups.length && i === chat.turns.length - 1 ? `<div class="sr-chat-ideas">${followups.map((f) => `<button type="button" data-ask="${esc(f)}" data-send="1">${esc(f)}</button>`).join("")}</div>` : "";
  return `<div class="tg-q"><div>${esc(t.q)}</div></div><div class="sr-ans" id="ans-${i}">${body}${srcs}</div>${next}`;
}

function chatBox(q) {
  const ideas = chat.turns.length ? [] : chat.about ? ["Summarize this class", "Which scriptures were opened, and why?", "What are the main points to remember?"]
    : q ? [`What did the classes teach about ${q}?`, `Where is ${q} in Scripture?`] : [];
  return `<section class="sr-chat" aria-label="CyberJudah AI">
    <div class="tg-a-head"><img src="/lion.webp" alt=""><b>CyberJudah AI</b><span>from the classes</span></div>
    ${chat.turns.length ? `<div class="sr-chat-log" aria-live="polite">${chat.turns.map(turnHtml).join("")}</div>` : `<p class="sr-chat-hint">${chat.about ? "Ask anything about this class. The answer comes from its notes, with a link to each moment." : "Ask a question in your own words. The answer quotes the classes, with a link to each source."}</p>`}
    ${ideas.length ? `<div class="sr-chat-ideas">${ideas.map((t) => `<button type="button" data-ask="${esc(t)}"${chat.about ? ' data-send="1"' : ""}>${esc(t)}</button>`).join("")}</div>` : ""}
    <form class="pb sr-chat-input${chat.busy ? " busy" : ""}"><textarea aria-label="CyberJudah AI" rows="1" placeholder="${chat.turns.length ? "Type a follow-up…" : "Type a question…"}" maxlength="300"></textarea>
      <div class="pb-actions"><span class="pb-tip"><kbd>Enter</kbd> to ask <span class="pb-bar" aria-hidden="true"></span> <kbd>Shift</kbd> + <kbd>Enter</kbd> new line</span>
      <button type="submit" class="pb-send" aria-label="${chat.busy ? "Answering" : "Ask"}"${chat.busy ? " disabled" : ""}>${chat.busy ? `<span class="pb-stop" aria-hidden="true"></span>` : icon("arrowUp", 16)}</button></div></form>
  </section>`;
}
function drawChat() {
  for (const el of document.querySelectorAll("[data-chat]")) {
    const keep = el.querySelector("textarea")?.value || "", was = el.querySelector(".sr-chat-log")?.scrollTop;
    el.innerHTML = chatBox(meant());
    el.querySelector("textarea").value = keep;
    // A new question shows at the bottom; a finished answer stays where it is being read.
    const log = el.querySelector(".sr-chat-log"); if (log) log.scrollTop = chat.busy || was === undefined ? log.scrollHeight : was;
  }
  $("app").classList.toggle("at-asked", library.turns.length > 0);
}

// While an answer streams, only its text changes: the box, the field and the list keep their place,
// so nothing flashes or jumps. The whole box is drawn again only when a turn starts or ends.
function drawAnswer() {
  const i = chat.turns.length - 1, t = chat.turns[i]; if (!t) return;
  const { answer } = splitFollowups(t.a || "");
  if (!answer) return;
  for (const el of document.querySelectorAll(`[data-chat] #ans-${i}`)) {
    let prose = el.querySelector(".prose");
    if (!prose) { el.innerHTML = `<div class="prose"></div>`; prose = el.firstChild; }
    prose.innerHTML = md(answer, t.sources);
    const log = el.closest(".sr-chat-log"); if (log && log.scrollHeight - log.scrollTop - log.clientHeight < 80) log.scrollTop = log.scrollHeight;
  }
}

async function sendAsk(question) {
  const q = question.trim().slice(0, 300);
  if (!q || chat.busy) return;
  const history = chat.turns.filter((t) => t.done && !t.error).map((t) => ({ q: t.q, a: splitFollowups(t.a).answer }));
  const turn = { q, a: "", sources: [], done: false }, mine = chat;
  chat.turns.push(turn); chat.busy = true; drawChat();
  try {
    const res = await fetch("/api/ask", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ q, history, ...(mine.about ? { about: mine.about.path } : {}) }) });
    if (!res.ok) { turn.error = (await res.json().catch(() => ({}))).error || "default"; return; }
    const reader = res.body.getReader(), dec = new TextDecoder(); let buf = "", last = 0;
    for (;;) {
      const { value, done } = await reader.read(); if (done) break;
      buf += dec.decode(value, { stream: true });
      const lines = buf.split("\n"); buf = lines.pop();
      for (const l of lines) { if (!l) continue; const m = JSON.parse(l); if (m.sources) turn.sources = m.sources; if (m.t) turn.a += m.t; }
      if (Date.now() - last > 120 && mine === chat) { last = Date.now(); drawAnswer(); }
    }
    if (!turn.a.trim()) turn.error = "default";
  } catch { turn.error = "default"; }
  finally { turn.done = true; mine.busy = false; if (mine === chat) drawChat(); }
}

// A result in the style of a web search: where it lives, the title as the link, then a line or two.
const PATH = { verse: "Scripture", class: "Classes", captains: "15 Min w/ The Captains", study: "4 Chapters a Day", precept: "Precepts", law: "Laws", case: "Cases", history: "Our Hidden History", encyclopedia: "Encyclopedia" };
// The way out: the same words on the open web, in a new tab.
const WEB = (q) => `https://www.google.com/search?q=${encodeURIComponent(q)}`;
const webLink = (q, label = "Search the web") => `<a class="gs-web" href="${esc(WEB(q))}" target="_blank" rel="noopener noreferrer">${icon("globe", 15)}<span>${esc(label)}</span>${icon("arrowUpRight", 13)}</a>`;
const plain = (s) => String(s || "").replace(/[\u0001\u0002]/g, "");
function crumb(kind, h) {
  const parts = ["cyberjudah.io", PATH[kind] || kind];
  if (h.teacher && NOTES.has(kind)) parts.push(h.teacher);
  return parts.map(esc).join(" › ");
}
function result(kind, h) {
  const url = esc(href(h.url));
  const pic = h.video ? `<a class="gs-thumb" href="${url}" tabindex="-1" aria-hidden="true"><img src="${esc(thumb(h.video))}" alt="" loading="lazy"></a>` : "";
  const date = h.date ? `<span class="gs-date">${esc(day(h.date))} — </span>` : "";
  const text = kind === "verse" ? `<span class="gs-kjv">${marked(h.snippet || "")}</span>` : h.snippet ? marked(h.snippet) : esc(h.sub || "");
  return `<div class="gs-r"><div class="gs-src"><span class="gs-fav" aria-hidden="true"><img src="/lion.webp" alt=""></span><span class="gs-site"><b>CyberJudah</b><cite>${crumb(kind, h)}</cite></span></div>
    <div class="gs-body"><div class="gs-text"><a class="gs-title" href="${url}"><h3>${marked(h.title)}${kind === "verse" ? " <em>KJV</em>" : ""}</h3></a><p class="gs-snip">${date}${text}</p></div>${pic}</div></div>`;
}

function pager(g) {
  const pages = Math.min(10, Math.ceil((g.total || 0) / 20));
  if (pages < 2) return "";
  const n = state.page;
  const nums = Array.from({ length: pages }, (_, i) => i === n ? `<span class="on" aria-current="page">${i + 1}</span>` : `<button type="button" data-goto="${i}">${i + 1}</button>`).join("");
  return `<nav class="gs-pager" aria-label="Pages">${n > 0 ? `<button type="button" data-goto="${n - 1}">‹ Previous</button>` : ""}${nums}${n < pages - 1 ? `<button type="button" data-goto="${n + 1}">Next ›</button>` : ""}</nav>`
    + (g.total > (n + 1) * 20 ? `<button type="button" class="gs-more" data-page="${n + 1}">More results</button>` : "");
}

// A result in a Material 3 list: a leading picture or icon, the title, who and when, then a line or two.
const KIND_ICON = { verse: "book", class: "book", captains: "book", study: "book", history: "book", encyclopedia: "book", precept: "check", law: "check", case: "arrowUpRight" };
function item(kind, h) {
  const meta = [h.teacher, day(h.date)].filter(Boolean).join(" · ");
  const lead = h.video ? `<span class="rs-pic"><img src="${esc(thumb(h.video))}" alt="" loading="lazy"></span>` : `<span class="rs-ic" aria-hidden="true">${icon(KIND_ICON[kind] || "arrowUpRight", 20)}</span>`;
  const text = kind === "verse" ? `<span class="rs-kjv">${marked(h.snippet || "")}</span>` : h.snippet && /\u0001/.test(h.snippet) ? `<span class="rs-snip">${marked(h.snippet)}</span>` : h.sub ? `<span class="rs-snip">${esc(h.sub)}</span>` : "";
  return `<li><a class="rs-item" href="${esc(href(h.url))}">${lead}<span class="rs-body"><span class="rs-title">${marked(h.title)}${kind === "verse" ? ` <em>KJV</em>` : ""}</span>${meta ? `<span class="rs-meta">${esc(meta)}</span>` : ""}${text}</span></a></li>`;
}

// The results, as before the web-search look: one section per kind (Scripture, Classes, ...), each a
// card of results with See all; inside one kind, its sort and teacher, pages, and the way back to all.
function render() {
  const { kind, q } = state;
  const groups = onlyExact(state.groups, q);
  state.fixed = kind ? state.fixed : correctionOf(q, groups);
  const box = $("results");
  const teachers = (state.teachers = state.teacher && state.teachers.length ? state.teachers : kind === "class" || !kind ? [...new Set([...(groups.find((g) => g.kind === "class")?.teachers || []), ...(state.teacher ? [state.teacher] : [])])].sort(byTeacher) : []);
  let tools = "";
  if (kind && NOTES.has(kind)) {
    tools += `<label class="rs-select"><span>Sort</span><select id="sort"><option value=""${state.sort ? "" : " selected"}>Best match</option><option value="new"${state.sort ? " selected" : ""}>Newest</option></select></label>`;
    if (kind === "class" && teachers.length) tools += `<label class="rs-select"><span>Teacher</span><select id="teacher">${["", ...teachers].map((t) => `<option value="${esc(t)}"${t === state.teacher ? " selected" : ""}>${esc(t || "Every teacher")}</option>`).join("")}</select></label>`;
  }
  const back = kind ? `<div class="rs-bar"><button type="button" class="rs-chip" data-kind="">${icon("chevron", 16, "rs-flip")}<span>All results</span></button>${tools}</div>` : "";
  const ask = `<a class="gs-ask" href="/" data-ask-instead>${icon("sparkle", 16)}<span>Ask CyberJudah AI: <b>${esc(meant())}</b></span>${icon("chevron", 14)}</a>`;
  const outs = `<div class="gs-outs">${ask}${webLink(q, `Search the web for “${q}”`)}</div>`;
  if (!groups.length) { box.innerHTML = `<div class="gs rs">${back}<div class="gs-cols"><div class="gs-main"><div class="rs-empty"><p class="gs-none">Nothing in the library matches <b>${esc(q)}</b>${kind ? ` in ${esc(LABEL[kind] || kind)}` : ""}${state.teacher ? ` from ${esc(state.teacher)}` : ""}.</p><ul class="gs-tips"><li>Check the spelling.</li><li>Try fewer or other words.</li><li>Ask CyberJudah AI in your own words.</li><li>Or look outside the library.</li></ul></div>${outs}</div></div></div>`; return; }
  const top = kind ? null : topOf(groups, q);
  const fix = state.fixed ? `<p class="gs-fix">Showing results for <a href="/?${esc(new URLSearchParams({ q: state.fixed }))}"><b>${esc(state.fixed)}</b></a>. No exact match for <i>${esc(q)}</i>.</p>` : "";
  const exact = groups.find((g) => g.kind === "verse")?.exact ? `<p class="gs-fix gs-exact">The exact verse${exactRef(q).to > exactRef(q).from ? "s" : ""} for <b>${esc(q)}</b>.</p>` : "";
  let main = `${fix}${exact}<div class="gs-phone-top" data-kp-phone>${top?.kind === "verse" ? topCard(top) : ""}</div>`;
  for (const g of groups) {
    if (!g.hits.length) continue;
    const label = g.label || LABEL[g.kind] || g.kind;
    const all = !kind && g.total > g.hits.length ? `<button type="button" class="rs-all" data-kind="${g.kind}" aria-label="See all ${esc(label)}">See all ${icon("chevron", 16)}</button>` : "";
    const count = g.total ? `<span class="rs-count">${g.total.toLocaleString("en-US")}</span>` : "";
    main += `<section class="rs-group g-${g.kind}" aria-labelledby="rs-h-${g.kind}"><header class="rs-head"><h2 id="rs-h-${g.kind}">${esc(label)}</h2>${count}${all}</header><ul class="rs-card">${g.hits.map((h) => item(g.kind, h)).join("")}</ul>${kind ? pager(g) : ""}</section>`;
  }
  if (state.source === "pagefind") main += `<p class="gs-note">The backup search is answering. Results are fuller when the main search is back.</p>`;
  main += outs;
  const side = `<div data-kp>${top && !kind ? topCard(top) : ""}</div><div class="gs-chat" data-chat>${chatBox(meant())}</div>`;
  box.innerHTML = `<div class="gs rs">${back}<div class="gs-cols"><div class="gs-main">${main}</div><aside class="gs-side" aria-label="About this search">${side}</aside></div></div>`;
  // A person or place named exactly gets a panel (fills in when its data arrives).
  const mine = seq;
  if (!kind && !state.page) panelFor(meant()).then((html) => { if (!html || mine !== seq) return; for (const el of box.querySelectorAll("[data-kp], [data-kp-phone]")) el.innerHTML = html; }).catch(() => {});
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
  if (view !== "page") $("app").classList.remove("at-reader", "at-bible");
  if (view !== "page" && $("page")) $("page").hidden = true;
  $("app").classList.toggle("at-page", view === "page");
  if (view === "page") { $("app").classList.remove("at-home", "at-results", "at-ask"); for (const id of ["home", "results", "ask"]) $(id).hidden = true; $("page").hidden = false; return; }
  $("app").classList.toggle("at-home", view === "home" || state.mode === "ask");
  $("app").classList.toggle("at-ask", state.mode === "ask");
  $("app").classList.toggle("at-results", view === "results" && state.mode === "search");
  $("home").hidden = view !== "home" || state.mode !== "search";
  $("results").hidden = view !== "results" || state.mode !== "search";
  $("ask").hidden = state.mode !== "ask";
  // On the home screen the search field sits in the page, under the name; everywhere else it is the fixed bar.
  const home = view === "home" && state.mode === "search";
  if (home && $("form").parentElement !== $("home-slot")) $("home-slot").append($("form"));
  else if (!home && $("form").parentElement !== $("app")) $("app").append($("form"));
}

function setMode(mode) {
  state.mode = mode;
  $("mode-search").setAttribute("aria-selected", mode === "search");
  $("mode-ask").setAttribute("aria-selected", mode === "ask");
  $("mode-search").classList.toggle("on", mode === "search");
  $("mode-ask").classList.toggle("on", mode === "ask");

  $("q").placeholder = "Search the library";
  if (mode === "ask") drawChat();
  show(state.q ? "results" : "home");
  syncTabs();
}

// The tab bar and the way back, the same on every screen: Search, the Bible, CyberJudah AI.
function syncTabs() {
  const tab = state.mode === "ask" ? "ask" : /^\/bible(\/|$)/.test(location.pathname) ? "bible" : "search";
  for (const [id, on] of [["mode-search", tab === "search"], ["mode-bible", tab === "bible"], ["mode-ask", tab === "ask"]]) { $(id).classList.toggle("on", on); $(id).setAttribute("aria-selected", String(on)); }
  $("seg").classList.toggle("ask", tab === "ask"); $("seg").classList.toggle("bible", tab === "bible");
  for (const a of document.querySelectorAll(".sr-nav a")) a.toggleAttribute("aria-current", location.pathname === a.getAttribute("href") || location.pathname.startsWith(`${a.getAttribute("href")}/`));
  $("back").hidden = !isPage(location.pathname) || state.mode === "ask";
  const toResults = !!history.state?.results;
  $("back").querySelector("span").textContent = toResults ? "Results" : "Back";
  $("back").setAttribute("aria-label", toResults ? "Back to results" : "Back");
  document.dispatchEvent(new CustomEvent("cj:back", { detail: { toResults } }));
}
const goTo = (url) => { markPlace(); keepResults(); history.pushState({ inSite: true }, "", url); route(); };

// Suggestions under the field while typing, like a web search: the search runs on Enter or a pick.
// Grouped by kind (recent, the search itself, people and places, pages, the web), every option with an id
// for aria-activedescendant, the typed part plain and the rest bold, and a spoken count when they change.
let timer, suggSeq = 0, active = -1, said = "";
const sugg = $("sugg");
const closeSugg = () => { sugg.hidden = true; sugg.innerHTML = ""; sugg.style.minHeight = ""; active = -1; $("q").setAttribute("aria-expanded", "false"); $("q").removeAttribute("aria-activedescendant"); $("form").classList.remove("open", "loading"); said = ""; };
const hl = (text, q) => {
  const i = q ? text.toLowerCase().indexOf(q.toLowerCase()) : -1;
  if (i < 0) return `<span class="gs-t"><b>${esc(text)}</b></span>`;
  const b = (s) => (s ? `<b>${esc(s)}</b>` : "");
  return `<span class="gs-t">${b(text.slice(0, i))}<span class="gs-typed">${esc(text.slice(i, i + q.length))}</span>${b(text.slice(i + q.length))}</span>`;
};
const announce = (n, q) => {
  const t = n ? `${n} suggestion${n === 1 ? "" : "s"}${q ? ` for ${q}` : ""}. Use the up and down arrows to choose.` : "";
  if (t !== said) { said = t; $("sugg-status").textContent = t; }
};
const syncClear = () => { $("q-clear").hidden = !$("q").value; };
$("q-clear").addEventListener("click", () => { $("q").value = ""; syncClear(); $("q").focus(); suggest(); if (state.q) { state.q = ""; run(); } });
async function quickTitles(q) {
  const res = await fetch(`/api/search?${new URLSearchParams({ q })}`);
  if (!res.ok) return [];
  const groups = (await res.json()).groups || [];
  const out = [];
  for (const g of groups) for (const h of g.hits.slice(0, g.kind === "verse" ? 1 : 2)) out.push({ title: plain(h.title), url: href(h.url), sub: [LABEL[g.kind], h.teacher].filter(Boolean).join(" · "), pic: h.video ? thumb(h.video) : "", kind: g.kind });
  return out.slice(0, 5);
}
async function suggest() {
  const q = $("q").value.trim(); const mine = ++suggSeq;
  if (state.mode !== "search") return closeSugg();
  const recent = recentList().filter((r) => !q || (r.toLowerCase().startsWith(q.toLowerCase()) && r.toLowerCase() !== q.toLowerCase())).slice(0, q ? 3 : 6);
  let n = 0;
  const opt = (tag, attrs, inner) => `<${tag} role="option" id="sg-${n++}" aria-selected="false" ${attrs}>${inner}</${tag}>`;
  const group = (key, label, rows) => (rows.length ? `<div class="gs-sg" role="group" aria-labelledby="sgh-${key}"><div class="gs-sh" id="sgh-${key}" role="presentation">${esc(label)}</div>${rows.join("")}</div>` : "");
  const go = (x) => opt("a", `class="gs-s gs-s-go" href="${esc(x.url)}"`, `${x.pic ? `<img class="gs-s-pic${x.kind === "people" ? " round" : ""}" src="${esc(x.pic)}" alt="">` : x.kind === "people" ? `<span class="gs-s-letter" aria-hidden="true">${esc(x.title.replace(/^(the|a|an)\s+/i, "").charAt(0).toUpperCase())}</span>` : `<span class="gs-s-tile" aria-hidden="true">${icon(x.kind === "places" ? "pin" : x.kind === "verse" ? "book" : "arrowUpRight", 16)}</span>`}<span>${hl(x.title, q)}<small>${esc(x.sub)}</small></span>`);
  const draw = (names = [], titles = [], loading = false) => {
    if (mine !== suggSeq) return;
    n = 0;
    const entities = names.slice(0, 3);
    const pages = titles.filter((t) => !entities.some((e) => e.url === t.url)).slice(0, 5);
    const html = [
      q ? group("q", "Search", [opt("button", `type="button" class="gs-s" data-sq="${esc(q)}"`, `${icon("search", 16, "gs-s-ic")}<span><b>${esc(q)}</b><small>Search the Scripture and the classes</small></span>`)]) : "",
      group("recent", "Recent searches", recent.map((r) => opt("div", `class="gs-s gs-s-recent" data-sq="${esc(r)}"`, `${icon("clock", 16, "gs-s-ic")}<span>${hl(r, q)}</span><button type="button" class="gs-s-x" tabindex="-1" data-forget-s="${esc(r)}" aria-label="Remove “${esc(r)}” from recent searches">${icon("close", 14)}</button>`))),
      group("names", "People and places", entities.map(go)),
      group("pages", "In the library", pages.map(go)),
      q ? group("web", "Elsewhere", [opt("a", `class="gs-s gs-s-web" href="${esc(WEB(q))}" target="_blank" rel="noopener noreferrer"`, `${icon("globe", 16, "gs-s-ic")}<span><b>Search the web for “${esc(q)}”</b><small>Opens in a new tab</small></span>`)]) : "",
    ].join("");
    if (!n || document.activeElement !== $("q")) return closeSugg();
    if (!sugg.hidden && loading) sugg.style.minHeight = `${sugg.offsetHeight}px`; else if (!loading) sugg.style.minHeight = "";
    sugg.innerHTML = html; sugg.hidden = false; active = -1;
    $("q").setAttribute("aria-expanded", "true"); $("q").removeAttribute("aria-activedescendant");
    $("form").classList.add("open"); $("form").classList.toggle("loading", loading);
    if (!loading) announce(n, q);
  };
  draw([], [], q.length >= 2);
  if (q.length < 2) return;
  const [names, titles] = await Promise.all([nameSuggestions(q).catch(() => []), quickTitles(q).catch(() => [])]);
  draw(names, titles);
}
const setActive = (i) => {
  const opts = [...sugg.querySelectorAll("[role=option]")];
  active = i;
  opts.forEach((o, k) => { o.classList.toggle("on", k === i); o.setAttribute("aria-selected", String(k === i)); });
  const o = opts[i];
  if (o) { $("q").setAttribute("aria-activedescendant", o.id); o.scrollIntoView({ block: "nearest" }); } else $("q").removeAttribute("aria-activedescendant");
  return o;
};
const forgetRecent = (r) => { saveRecent(recentList().filter((x) => x !== r)); suggest(); };
function searchFor(q) {
  closeSugg(); $("q").value = q; syncClear(); remember(q);
  clearTimeout(timer); state.q = q.trim(); state.kind = ""; state.teacher = ""; state.sort = ""; state.page = 0; run(); $("q").blur();
}
let typed = "";
$("q").addEventListener("input", () => { typed = $("q").value; syncClear(); clearTimeout(timer); timer = setTimeout(suggest, 120); });
$("q").addEventListener("focus", () => { typed = $("q").value; warmNames(); suggest(); });
$("q").addEventListener("blur", () => setTimeout(() => { if (!sugg.contains(document.activeElement)) closeSugg(); }, 150));
$("q").addEventListener("keydown", (e) => {
  const opts = [...sugg.querySelectorAll("[role=option]")];
  if (sugg.hidden || !opts.length) return;
  if (e.key === "ArrowDown" || e.key === "ArrowUp") {
    e.preventDefault();
    const n = opts.length;
    const o = setActive(e.key === "ArrowDown" ? (active + 1 >= n ? -1 : active + 1) : (active - 1 < -1 ? n - 1 : active - 1));
    // The field shows the highlighted search; moving past the last one brings back what was typed.
    $("q").value = o?.dataset.sq ?? typed; syncClear();
  } else if (e.key === "Enter" && active >= 0) {
    e.preventDefault(); const o = opts[active];
    if (o.dataset.sq !== undefined) { searchFor(o.dataset.sq); return; }
    closeSugg(); if (o.target === "_blank") { open(o.href, "_blank", "noopener"); return; } goTo(o.getAttribute("href"));
  } else if (e.key === "Delete" && e.shiftKey && active >= 0 && opts[active].classList.contains("gs-s-recent")) { e.preventDefault(); forgetRecent(opts[active].dataset.sq); }
  else if (e.key === "Escape") { e.stopPropagation(); if (active >= 0) { $("q").value = typed; setActive(-1); } else closeSugg(); }
});
sugg.addEventListener("mousedown", (e) => e.preventDefault());
sugg.addEventListener("click", (e) => {
  const x = e.target.closest("[data-forget-s]"); if (x) { forgetRecent(x.dataset.forgetS); return; }
  const b = e.target.closest("[data-sq]"); if (b) searchFor(b.dataset.sq); else if (e.target.closest("a")) { closeSugg(); $("q").blur(); }
});
$("form").addEventListener("submit", (e) => { e.preventDefault(); searchFor($("q").value); });
// Search: from a page back to the results (or home); tapped again on the results, home, like a tab tapped twice on iPhone.
$("mode-search").addEventListener("click", () => {
  if (isPage(location.pathname)) { if (state.mode !== "search") setMode("search"); goTo(state.q ? `/?${new URLSearchParams(params())}` : "/"); return; }
  if (state.mode === "search" && location.search) { goTo("/"); return; }
  setMode("search");
});
$("ai-pill").addEventListener("click", () => { const q = $("q").value.trim(); closeSugg(); setMode("ask"); if (q) sendAsk(q); });
$("mode-ask").addEventListener("click", () => setMode("ask"));
$("mode-bible").addEventListener("click", () => { if (state.mode === "ask") setMode("search"); goTo(localStorage.getItem("cj-bible") || "/bible"); });
// Back: to the screen before, inside the site; from a page opened directly, to its section or home.
$("back").addEventListener("click", () => {
  if (history.state?.inSite) { history.back(); return; }
  const p = location.pathname;
  goTo(/^\/bible\/./.test(p) ? "/bible" : "/");
});
const pick = (e) => { const f = e.target.closest("button[data-forget]"); if (f) { saveRecent(recentList().filter((x) => x !== f.dataset.forget)); return; }
  const b = e.target.closest("button[data-q]"); if (!b) return; const q = b.dataset.q; remember(q); $("q").value = q; state = { ...state, q, kind: "", teacher: "", sort: "", page: 0 }; run(); };
$("recent").addEventListener("click", pick);
document.querySelector(".hm-try").addEventListener("click", (e) => { const b = e.target.closest("button[data-q]"); if (b) searchFor(b.dataset.q); });
$("recent-clear").addEventListener("click", () => saveRecent([]));
// A result opened or a search sent keeps the search; "/" goes to the field, Escape clears it.
// The chat box lives in the results (wide screens) and in Ask AI mode: one set of handlers for both.
document.addEventListener("input", (e) => { const t = e.target.closest?.(".sr-chat-input textarea"); if (!t) return; t.style.height = "auto"; t.style.height = Math.min(t.scrollHeight, 200) + "px"; t.form.classList.toggle("has", !!t.value.trim()); });
document.addEventListener("submit", (e) => { const f = e.target.closest(".sr-chat-input"); if (!f) return; e.preventDefault(); const t = f.querySelector("textarea"); const v = t.value; t.value = ""; sendAsk(v); });
document.addEventListener("keydown", (e) => { const t = e.target.closest?.(".sr-chat-input textarea"); if (t && e.key === "Enter" && !e.shiftKey) { e.preventDefault(); const v = t.value; t.value = ""; sendAsk(v); } });
document.addEventListener("click", (e) => { const b = e.target.closest(".sr-chat button[data-ask]"); if (!b) return; if (b.dataset.send) { sendAsk(b.dataset.ask); return; } const t = b.closest(".sr-chat").querySelector("textarea"); t.value = b.dataset.ask; t.dispatchEvent(new Event("input", { bubbles: true })); t.focus(); });
$("results").addEventListener("change", (e) => {
  if (e.target.id === "sort") state.sort = e.target.value; else if (e.target.id === "teacher") state.teacher = e.target.value; else return;
  state.page = 0; state.groups = []; run();
});
$("results").addEventListener("click", (e) => { if (e.target.closest("a.gs-title, a.gs-thumb, a.tg-ref")) remember(state.q); });
document.addEventListener("keydown", (e) => {
  if (e.key === "/" && document.activeElement !== $("q") && !e.metaKey && !e.ctrlKey) { e.preventDefault(); $("q").focus(); }
  else if (e.key === "Escape" && document.activeElement === $("q") && $("q").value) { $("q").value = ""; state.q = ""; run(); }
});
drawRecent();
$("results").addEventListener("click", (e) => {
  if (e.target.closest("button[data-all-teachers]")) { state.allTeachers = true; render(); return; }
  const b = e.target.closest("button[data-kind], button[data-page], button[data-goto], button[data-teacher], button[data-sort]"); if (!b) return;
  if (b.dataset.page) { state.page = Number(b.dataset.page); run(false); return; }
  if (b.dataset.goto) { state.page = Number(b.dataset.goto); state.groups = []; run(false); scrollTo({ top: 0 }); $("main").scrollTo({ top: 0 }); return; }
  if (b.dataset.sort !== undefined) state.sort = b.dataset.sort;
  else if (b.dataset.teacher !== undefined) { state.teacher = b.dataset.teacher; state.kind = "class"; }
  else { state.kind = b.dataset.kind || ""; state.teacher = ""; state.sort = ""; }
  state.page = 0; state.groups = []; run(); $("main").scrollTo({ top: 0 });
});

fetch(`${DATA}/api/stats.json`).then((r) => r.json()).then((s) => {
  $("latest").innerHTML = (s.recent || []).filter((n) => n.kind === "class").slice(0, 4).map((n) =>
    `<a class="tg-hit class" href="${esc(href(n.url))}">${n.thumb ? `<span class="thumb"><img src="${esc(DATA + n.thumb)}" alt="" loading="lazy"></span>` : `<span class="thumb none">${icon("book", 18)}</span>`}<span class="lines"><b>${esc(n.title)}</b><small>${esc([n.teacher, day(n.date)].filter(Boolean).join(" · "))}</small></span></a>`).join("");
  $("latest-box").hidden = !$("latest").children.length;
  // The library's size, as counters under the search.
  const hud = [["verses", "verses"], ["classes", "classes"], ["laws", "laws"], ["precepts", "precepts"], ["cases", "cases"]].filter(([k]) => Number.isFinite(s[k]));
  $("hud").innerHTML = hud.map(([k, l]) => `<div><dt>${l}</dt><dd>${s[k].toLocaleString("en-US")}</dd></div>`).join("");
  $("hud").hidden = !hud.length;
}).catch(() => { $("latest-box").hidden = true; });

// A missing thumbnail is dropped (CSP allows no inline handlers).
// A picture that fails is taken away; a class picture first tries YouTube's own copy of it.
document.addEventListener("error", (e) => {
  const img = e.target; if (!(img instanceof HTMLImageElement)) return;
  if (img.dataset.yt && !img.dataset.tried) { img.dataset.tried = "1"; img.src = `https://i.ytimg.com/vi/${encodeURIComponent(img.dataset.yt)}/mqdefault.jpg`; return; }
  img.remove();
}, true);

// CyberJudah AI asked about one class, in a sheet over its page. Each class keeps its own conversation.
const classChats = new Map();
let aiSheet = null;
addEventListener("cj-ask", (e) => { const q = String(e.detail?.q || "").trim(); setMode("ask"); if (q) sendAsk(q); });
addEventListener("cj-ask-about", (e) => {
  const { path, title } = e.detail;
  if (!classChats.has(path)) classChats.set(path, { turns: [], busy: false, about: { path, title } });
  chat = classChats.get(path);
  if (!aiSheet) {
    aiSheet = document.createElement("dialog"); aiSheet.className = "pg-sheet ra-ai"; aiSheet.setAttribute("aria-labelledby", "ra-ai-title");
    aiSheet.addEventListener("close", () => { chat = library; drawChat(); });
    aiSheet.addEventListener("click", (ev) => {
      if (ev.target === aiSheet || ev.target.closest("[data-close]")) { aiSheet.close(); return; }
      // A source opens its moment of the class on the page underneath.
      if (ev.target.closest(".sr-srcs a, .prose a")) aiSheet.close();
    });
    $("app").append(aiSheet);
  }
  aiSheet.innerHTML = `<div class="pg-sheet-in"><header class="pg-sheet-head"><span class="pg-sheet-grab" aria-hidden="true"></span><h2 id="ra-ai-title">CyberJudah AI</h2><button type="button" class="pg-sheet-x" data-close aria-label="Close">✕</button></header><p class="ra-ai-of">About this class: ${esc(title)}</p><div data-chat></div></div>`;
  drawChat();
  aiSheet.showModal();
  aiSheet.querySelector("textarea")?.focus({ preventScroll: true });
});

// Back to results finds them as they were: the same query, filter, page and scroll position.
let kept = null;
const keepResults = () => { if ($("app").classList.contains("at-results")) kept = { search: location.search, groups: state.groups, source: state.source, page: state.page, fixed: state.fixed, y: scrollY, my: $("main").scrollTop }; };

// One page app: the search, Ask AI, and a page for every result, moving between them without a reload.
// Each screen keeps its own place: Back and Forward return to where it was left, a new screen opens at its top.
history.scrollRestoration = "manual";
let placeTimer = 0, putting = 0;
const stopPutting = () => { clearInterval(putting); putting = 0; };
const toTop = () => { scrollTo(0, 0); $("main").scrollTo(0, 0); };
// Put a screen back where it was, again while pictures and maps above it take their room; a touch stops it.
const putBack = (y = 0, my = 0) => {
  stopPutting(); let tries = 0;
  const put = () => { scrollTo(0, y); $("main").scrollTo(0, my); if (++tries > 30 || (Math.abs(scrollY - y) < 2 && Math.abs($("main").scrollTop - my) < 2 && tries > 4)) stopPutting(); };
  put(); putting = setInterval(put, 100);
};
for (const ev of ["wheel", "touchstart", "keydown", "mousedown"]) addEventListener(ev, stopPutting, { passive: true, capture: true });
const markPlace = () => { clearTimeout(placeTimer); history.replaceState({ ...(history.state || {}), y: scrollY, my: $("main").scrollTop }, ""); };
addEventListener("scroll", () => { clearTimeout(placeTimer); if (!putting) placeTimer = setTimeout(markPlace, 200); }, { passive: true, capture: true });
function route() {
  if (isPage(location.pathname)) {
    if (state.mode !== "search") setMode("search");
    show("page");
    const at = history.state;
    if (!location.hash) toTop();
    drawPage($("page")).then(() => { if (at && at.y != null && !location.hash) putBack(at.y, at.my); });
    syncTabs();
    return;
  }
  document.title = "CyberJudah · Search";
  const start = new URLSearchParams(location.search);
  state.q = (start.get("q") || "").trim(); state.kind = start.get("kind") || ""; state.teacher = start.get("teacher") || ""; state.sort = start.get("sort") === "new" ? "new" : ""; state.page = 0; state.groups = [];
  $("q").value = state.q; syncClear();
  if (state.q && kept && kept.search === location.search) {
    Object.assign(state, { groups: kept.groups, source: kept.source, page: kept.page });
    show("results"); render();
    putBack(kept.y, kept.my);
  } else if (state.q) { toTop(); run(false); } else { show("home"); toTop(); }
  syncTabs();
}
document.addEventListener("click", (e) => {
  const a = e.target.closest("a[href]");
  if (!a || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || a.target === "_blank") return;
  if (a.hasAttribute("data-ask-instead")) { e.preventDefault(); const q = meant(); setMode("ask"); if (q) sendAsk(q); return; }
  const u = new URL(a.href, location.href);
  if (u.origin !== location.origin || !(isPage(u.pathname) || u.pathname === "/")) return;
  e.preventDefault();
  // A chapter turned inside the reader replaces its place, so Back still leads to the results.
  if (a.hasAttribute("data-replace")) { history.replaceState(history.state, "", u); route(); return; }
  const from = $("app").classList.contains("at-results") ? location.pathname + location.search : history.state?.from;
  keepResults(); markPlace();
  history.pushState({ inSite: true, ...(from ? { from } : {}), ...(from && $("app").classList.contains("at-results") ? { results: true } : {}) }, "", u);
  route();
});
addEventListener("popstate", route);
route();
homeShelf($("shelf"));
homeExample($("example"));
