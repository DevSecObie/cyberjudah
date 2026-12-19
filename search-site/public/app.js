// The search page. Asks /api/search (Meilisearch); when that answers 503 or fails, searches
// the Pagefind index that data.cyberjudah.io publishes, in the browser.
const DATA = "https://data.cyberjudah.io";
const SITE = "https://cyberjudah.io";
const KINDS = [["verse", "Scripture"], ["class", "Classes"], ["captains", "15 Min w/ The Captains"], ["study", "4 Chapters a Day"],
  ["precept", "Precepts"], ["law", "Laws"], ["case", "Cases"], ["history", "Our Hidden History"], ["encyclopedia", "Encyclopedia"]];
const LABEL = Object.fromEntries(KINDS);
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

function row(kind, h) {
  const meta = [h.teacher, day(h.date)].filter(Boolean).join(" · ");
  const img = h.video ? `<img src="${esc(thumb(h.video))}" alt="" loading="lazy" width="112" height="63">` : "";
  if (kind === "verse") return `<a class="row" href="${esc(href(h.url))}"><span><span class="ref">${marked(h.title)}</span><span class="v">${marked(h.snippet || "")}</span></span></a>`;
  return `<a class="row" href="${esc(href(h.url))}">${img}<span><b>${marked(h.title)}</b>${meta ? `<span class="m">${esc(meta)}</span>` : ""}${/\u0001/.test(h.snippet || "") ? `<span class="s">${marked(h.snippet)}</span>` : ""}</span></a>`;
}

function render() {
  const { groups, kind, q } = state;
  const box = $("results");
  if (!groups.length) { box.innerHTML = `<p class="note">// nothing found for “${esc(q)}”</p>`; return; }
  const chips = [["", "All"], ...KINDS.filter(([k]) => kind === k || groups.some((g) => g.kind === k))];
  let html = `<div class="filters">${chips.map(([k, l]) => `<button type="button" class="chip" data-kind="${k}" aria-pressed="${k === kind}">${esc(l)}</button>`).join("")}</div>`;
  for (const g of groups) {
    html += `<div class="group"><h2 class="lab">// ${esc(g.label || LABEL[g.kind] || g.kind)}</h2>${g.hits.map((h) => row(g.kind, h)).join("")}`;
    if (!kind && g.total > g.hits.length) html += `<button type="button" class="more" data-kind="${g.kind}">see all ${esc((g.label || "").toLowerCase())} →</button>`;
    if (kind && g.total > (state.page + 1) * 20) html += `<button type="button" class="more" data-page="${state.page + 1}">more →</button>`;
    html += `</div>`;
  }
  if (state.source === "pagefind") html += `<p class="note">// backup search in use: results are fuller when the main search is back</p>`;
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
  $("q").placeholder = mode === "search" ? "search a word, a verse, a teacher" : "ask the classes a question";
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
$("try").addEventListener("click", (e) => { const b = e.target.closest("button"); if (!b) return; $("q").value = b.textContent; state = { ...state, q: b.textContent, kind: "", page: 0 }; run(); });
$("results").addEventListener("click", (e) => {
  const b = e.target.closest("button"); if (!b) return;
  if (b.dataset.page) { state.page = Number(b.dataset.page); run(false); return; }
  state.kind = b.dataset.kind || ""; state.page = 0; run(); window.scrollTo({ top: 0 });
});

$("try").innerHTML = EXAMPLES.map((x) => `<button type="button" class="chip">${esc(x)}</button>`).join("");
fetch(`${DATA}/api/stats.json`).then((r) => r.json()).then((s) => {
  $("latest").innerHTML = `<div class="card">${(s.recent || []).filter((n) => n.kind === "class").slice(0, 4).map((n) =>
    `<a class="row" href="${esc(href(n.url))}">${n.thumb ? `<img src="${esc(DATA + n.thumb)}" alt="" loading="lazy" width="112" height="63">` : ""}<span><b>${esc(n.title)}</b><span class="m">${esc([n.teacher, day(n.date)].filter(Boolean).join(" · "))}</span></span></a>`).join("")}</div>`;
}).catch(() => {});

// A missing thumbnail is dropped (CSP allows no inline handlers).
document.addEventListener("error", (e) => { if (e.target instanceof HTMLImageElement) e.target.remove(); }, true);

const start = new URLSearchParams(location.search);
if (start.get("q")) { $("q").value = start.get("q"); state.q = start.get("q").trim(); state.kind = start.get("kind") || ""; run(false); }
