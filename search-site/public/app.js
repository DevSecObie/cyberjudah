// The search page. Asks /api/search (Meilisearch); when that answers 503 or fails, searches
// the Pagefind index that data.cyberjudah.io publishes, in the browser.
const DATA = "https://data.cyberjudah.io";
const SITE = "https://cyberjudah.io";
const KINDS = [["verse", "Scripture"], ["class", "Classes"], ["captains", "15 Min w/ The Captains"], ["study", "4 Chapters a Day"],
  ["precept", "Precepts"], ["law", "Laws"], ["case", "Cases"], ["history", "Our Hidden History"], ["encyclopedia", "Encyclopedia"]];
const LABEL = Object.fromEntries(KINDS);
const NOTES = new Set(["class", "captains", "study", "history", "encyclopedia"]);
const EXAMPLES = ["Edom", "the sceptre shall not depart", "Sabbath", "Bishop Nathanyel", "Jubilees"];

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
// Meilisearch marks matches with \u0001…\u0002; everything else is escaped text.
const marked = (s) => esc(s).replace(/\u0001/g, "<mark>").replace(/\u0002/g, "</mark>");
const href = (url) => (/^https?:/.test(url) ? url : SITE + url);
const day = (d) => { if (!d) return ""; const [y, m, dd] = d.split("-").map(Number); return new Date(y, m - 1, dd).toLocaleDateString("en-US", { year: "numeric", month: "short", day: "numeric" }); };
const thumb = (video) => (video ? `${DATA}/img/classes/${encodeURIComponent(video)}.jpg` : "");

let state = { q: "", kind: "", page: 0, groups: [], source: "", mode: "search" };
let seq = 0;

const ICON = {
  search: "M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14Zm9 3-4.35-4.35",
  sparkle: "M12 3c.6 4.2 2.8 6.4 7 7-4.2.6-6.4 2.8-7 7-.6-4.2-2.8-6.4-7-7 4.2-.6 6.4-2.8 7-7Z",
  chevron: "m9 6 6 6-6 6",
  book: "M4 5.5A2.5 2.5 0 0 1 6.5 3H20v15H6.5A2.5 2.5 0 0 0 4 20.5v-15Zm0 15A2.5 2.5 0 0 0 6.5 23H20v-5",
};
const icon = (name, size = 16, cls = "") => `<svg${cls ? ` class="${cls}"` : ""} width="${size}" height="${size}" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="${ICON[name]}"/></svg>`;
const ASK = "https://web.cyberjudah.io/";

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

function render() {
  const { groups, kind, q } = state;
  const box = $("results");
  const ask = `<a class="tg-instant-ask" href="${ASK}"><span class="tile">${icon("sparkle")}</span><span><b>Ask AI instead</b><small>${esc(q)}</small></span>${icon("chevron", 16, "chev")}</a>`;
  if (!groups.length) { box.innerHTML = ask + `<div class="tg-empty">${icon("search", 26)}<span>Nothing in the library matches “${esc(q)}”${kind ? ` in ${esc(LABEL[kind] || kind)}` : ""}. Try Ask AI.</span></div>`; return; }
  const chips = [["", "All"], ...KINDS.filter(([k]) => kind === k || groups.some((g) => g.kind === k))];
  let html = ask + `<div class="tg-chips tg-search-kinds" role="group" aria-label="Limit the results to">${chips.map(([k, l]) => `<button type="button" data-kind="${k}" class="${k === kind ? "on" : ""}" aria-pressed="${k === kind}">${esc(l)}</button>`).join("")}</div>`;
  for (const g of groups) {
    const title = g.label || LABEL[g.kind] || g.kind;
    html += `<section class="tg-instant-group"><div class="tg-header">${esc(title)}</div><div class="tg-section">${g.hits.map((h) => row(g.kind, h)).join("")}</div>`;
    if (!kind && g.total > g.hits.length) html += `<button type="button" class="tg-instant-more" data-kind="${g.kind}">Show more ${esc(title.toLowerCase())}</button>`;
    if (kind && g.total > (state.page + 1) * 20) html += `<button type="button" class="tg-instant-more" data-page="${state.page + 1}">Show more</button>`;
    html += `</section>`;
  }
  if (state.source === "pagefind") html += `<p class="tg-foot tg-note-backup">The backup search is answering. Results are fuller when the main search is back.</p>`;
  box.innerHTML = html;
}

async function viaServer(q, kind, page) {
  const res = await fetch(`/api/search?${new URLSearchParams({ q, ...(kind ? { kind } : {}), ...(page ? { page } : {}) })}`);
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
  if (!q) { show("home"); if (push) history.replaceState(null, "", "/"); return; }
  show("results");
  if (!state.page && !state.groups.length) $("results").innerHTML = `<div class="tg-instant-wait"><i></i><i></i><i></i></div>`;
  if (push) history.replaceState(null, "", `/?${new URLSearchParams({ q, ...(kind ? { kind } : {}) })}`);
  let groups, source = "server";
  try { groups = await viaServer(q, kind, page); }
  catch { source = "pagefind"; try { groups = await viaPagefind(q, kind); } catch { groups = []; } }
  if (mine !== seq) return;
  state.groups = page ? mergePage(groups) : groups; state.source = source;
  render();
}
const mergePage = (groups) => (state.groups.length && groups.length ? [{ ...groups[0], hits: [...state.groups[0].hits, ...groups[0].hits] }] : groups);

function show(view) {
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
  $("q").placeholder = mode === "search" ? "Search the library" : "Ask CyberJudah AI…";
  show(state.q ? "results" : "home");
}

let timer;
$("q").addEventListener("input", () => {
  clearTimeout(timer);
  timer = setTimeout(() => { if (state.mode !== "search") return; state.q = $("q").value.trim(); state.kind = ""; state.page = 0; run(); }, 180);
});
$("form").addEventListener("submit", (e) => {
  e.preventDefault();
  if (state.mode === "ask") { location.href = $("ask-link").href; return; }
  clearTimeout(timer); state.q = $("q").value.trim(); state.kind = ""; state.page = 0; run(); $("q").blur();
});
$("mode-search").addEventListener("click", () => setMode("search"));
$("mode-ask").addEventListener("click", () => setMode("ask"));
$("try").addEventListener("click", (e) => { const b = e.target.closest("button"); if (!b) return; const q = b.dataset.q; $("q").value = q; state = { ...state, q, kind: "", page: 0 }; run(); });
$("results").addEventListener("click", (e) => {
  const b = e.target.closest("button[data-kind], button[data-page]"); if (!b) return;
  if (b.dataset.page) { state.page = Number(b.dataset.page); run(false); return; }
  state.kind = b.dataset.kind || ""; state.page = 0; state.groups = []; run(); $("main").scrollTo({ top: 0 });
});

$("try").innerHTML = EXAMPLES.map((x) => `<button type="button" class="tg-row tap" data-q="${esc(x)}">${icon("search", 16, "tg-try-icon")}<span class="tg-row-text">${esc(x)}</span>${icon("chevron", 16, "tg-chev")}</button>`).join("");
fetch(`${DATA}/api/stats.json`).then((r) => r.json()).then((s) => {
  $("latest").innerHTML = (s.recent || []).filter((n) => n.kind === "class").slice(0, 4).map((n) =>
    `<a class="tg-hit class" href="${esc(href(n.url))}">${n.thumb ? `<span class="thumb"><img src="${esc(DATA + n.thumb)}" alt="" loading="lazy"></span>` : `<span class="thumb none">${icon("book", 18)}</span>`}<span class="lines"><b>${esc(n.title)}</b><small>${esc([n.teacher, day(n.date)].filter(Boolean).join(" · "))}</small></span></a>`).join("");
}).catch(() => { $("latest").parentElement.hidden = true; });

// A missing thumbnail is dropped (CSP allows no inline handlers).
document.addEventListener("error", (e) => { if (e.target instanceof HTMLImageElement) e.target.remove(); }, true);

const start = new URLSearchParams(location.search);
if (start.get("q")) { $("q").value = start.get("q"); state.q = start.get("q").trim(); state.kind = start.get("kind") || ""; run(false); }
