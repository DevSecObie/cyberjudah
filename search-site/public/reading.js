// Finding your way on a long page of notes: a list of its sections, a way back to the top,
// and a way back to the place you were reading, now or on your next visit.

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const ICON = {
  list: `<svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M8 6h12M8 12h12M8 18h12"/><path d="M3.5 6h.01M3.5 12h.01M3.5 18h.01"/></svg>`,
  up: `<svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 19V5M6 11l6-6 6 6"/></svg>`,
  find: `<svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>`,
  ai: `<svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z"/><path d="M19 15l.7 2.3L22 18l-2.3.7L19 21l-.7-2.3L16 18l2.3-.7z"/></svg>`,
  chev: (d) => `<svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="${d === "up" ? "m6 15 6-6 6 6" : "m6 9 6 6 6-6"}"/></svg>`,
  back: `<svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 14 4 9l5-5"/><path d="M4 9h10a6 6 0 0 1 0 12h-3"/></svg>`,
};
const KEY = (path) => `cj-place:${path}`;
const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
let live = null;

// The page scrolls in the window on a phone and inside the main column on a computer.
const main = () => document.getElementById("main");
const inMain = () => { const m = main(); return m && m.scrollHeight > m.clientHeight + 4 && getComputedStyle(m).overflowY !== "visible"; };
const nowY = () => (inMain() ? main().scrollTop : scrollY);
const fullY = () => (inMain() ? main().scrollHeight - main().clientHeight : document.documentElement.scrollHeight - innerHeight);
const goY = (y, smooth = true) => (inMain() ? main() : window).scrollTo({ top: Math.max(0, y), behavior: smooth && !calm() ? "smooth" : "auto" });
const topOf = (node) => node.getBoundingClientRect().top - (inMain() ? main().getBoundingClientRect().top : 0) + nowY();
const headroom = () => (innerWidth >= 1024 ? 84 : 68);

/**
 * @param {HTMLElement} article the note, already drawn
 * @param {string} path the note's address, the key its place is kept under
 * @param {{resume?: boolean, title?: string, ask?: boolean}} opts resume: offer the place kept from an earlier visit;
 *   title and ask: the note's name, and whether CyberJudah AI can be asked about it
 */
export function readingAids(article, path, { resume = true, title = "", ask = false } = {}) {
  live?.abort(); live = new AbortController();
  const { signal } = live, body = article.querySelector(".pg-main");
  if (!body) return;

  // The sections: the note's own headings.
  const heads = [...body.querySelectorAll("h2, h3")].filter((h) => h.textContent.trim());
  heads.forEach((h, i) => { if (!h.id) h.id = `s${i + 1}`; });
  const hasList = heads.length >= 3;
  const rows = heads.map((h) => `<a href="#${esc(h.id)}" data-sec="${esc(h.id)}" class="${h.tagName === "H3" ? "sub" : ""}">${esc(h.textContent.trim())}</a>`).join("");

  const aids = document.createElement("div");
  aids.className = "ra";
  aids.innerHTML = `<div class="ra-bar" aria-hidden="true"><i></i></div>
    <div class="ra-tools">
      <button type="button" class="ra-tool ra-find-open" aria-label="Find on this page">${ICON.find}<span>Find</span></button>
      ${ask ? `<button type="button" class="ra-tool ra-ask" aria-label="Ask CyberJudah AI about this class">${ICON.ai}<span>Ask AI about this class</span></button>` : ""}
      ${hasList ? `<button type="button" class="ra-tool ra-open" aria-haspopup="dialog">${ICON.list}<span>Contents</span></button>` : ""}
    </div>
    <form class="ra-find" role="search" hidden><span class="ra-find-i">${ICON.find}</span><input type="search" aria-label="Find on this page" placeholder="Find on this page" autocomplete="off" autocapitalize="off" spellcheck="false" enterkeyhint="search"><span class="ra-find-none" hidden>No matches</span><button type="button" class="ra-find-prev" aria-label="Previous match">${ICON.chev("up")}</button><button type="button" class="ra-find-next" aria-label="Next match">${ICON.chev("down")}</button><button type="button" class="ra-find-x" aria-label="Close find">✕</button></form>
    <button type="button" class="ra-top" aria-label="Back to top" hidden>${ICON.up}</button>
    <div class="ra-place" role="status" hidden><button type="button" class="ra-place-go">${ICON.back}<span></span></button><button type="button" class="ra-place-x" aria-label="Dismiss">✕</button></div>
    ${hasList ? `<dialog class="pg-sheet ra-sheet" aria-labelledby="ra-title"><div class="pg-sheet-in"><header class="pg-sheet-head"><span class="pg-sheet-grab" aria-hidden="true"></span><h2 id="ra-title">On this page</h2><button type="button" class="pg-sheet-x" data-close aria-label="Close">✕</button></header><nav class="ra-list" aria-label="On this page">${rows}</nav></div></dialog>` : ""}`;
  // The controls sit over the page, above its bars; they leave with the note.
  (document.getElementById("app") || document.body).append(aids);
  signal.addEventListener("abort", () => aids.remove());
  const gone = new MutationObserver(() => { if (!article.isConnected) { gone.disconnect(); live?.abort(); } });
  gone.observe(article.parentNode, { childList: true });
  // Computer: the list stays beside the notes, under the recording.
  const side = article.querySelector(".pg-side");
  if (side) {
    const stick = document.createElement("div"); stick.className = "ra-stick";
    const vid = side.querySelector(".pg-video"); if (vid) stick.append(vid);
    stick.insertAdjacentHTML("beforeend", `<div class="ra-row"><button type="button" class="ra-btn ra-find-open">${ICON.find}<span>Find on this page</span></button>${ask ? `<button type="button" class="ra-btn ra-ask">${ICON.ai}<span>Ask AI about this class</span></button>` : ""}</div>`
      + (hasList ? `<nav class="ra-toc" aria-label="On this page"><h2>On this page</h2><div class="ra-list">${rows}</div></nav>` : ""));
    side.prepend(stick);
  }
  const $ = (s) => aids.querySelector(s), bar = $(".ra-bar i"), top = $(".ra-top"), place = $(".ra-place"), sheet = $(".ra-sheet"), open = $(".ra-open");

  // Where you were: kept before every jump, so one tap returns to it.
  let was = null;
  const offer = (y, label) => { was = y; delete place.dataset.armed; place.querySelector("span").textContent = label; place.hidden = false; };
  const keep = () => { if (nowY() > 200) offer(nowY(), "Back to where you were"); };
  const section = (y = nowY()) => { let cur = null; for (const h of heads) { if (topOf(h) - headroom() - 12 <= y) cur = h; else break; } return cur; };
  const jump = (id) => { const h = document.getElementById(id); if (!h) return; keep(); goY(topOf(h) - headroom()); };

  // Find on this page: every match is marked, the arrows step through them.
  const find = $(".ra-find"), field = find.querySelector("input"), none = $(".ra-find-none");
  let hits = [], at = -1, findTimer = 0;
  const clearHits = () => { for (const m of body.querySelectorAll("mark.ra-hit")) { const p = m.parentNode; p.replaceChild(document.createTextNode(m.textContent), m); p.normalize(); } hits = []; at = -1; };
  const show = (i) => {
    if (!hits.length) return;
    hits[at]?.classList.remove("cur"); at = (i + hits.length) % hits.length; hits[at].classList.add("cur");
    goY(topOf(hits[at]) - innerHeight / 2 + 40, false);
  };
  const search = () => {
    clearHits();
    const q = field.value.trim().toLowerCase();
    none.hidden = true;
    if (q.length < 2) return;
    const walker = document.createTreeWalker(body, NodeFilter.SHOW_TEXT, { acceptNode: (n) => (n.parentElement.closest("script, style, button.pg-time") ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT) });
    const nodes = []; for (let n = walker.nextNode(); n; n = walker.nextNode()) if (n.nodeValue.toLowerCase().includes(q)) nodes.push(n);
    for (const n of nodes) {
      const text = n.nodeValue, low = text.toLowerCase(), frag = document.createDocumentFragment();
      let from = 0;
      for (let i = low.indexOf(q); i !== -1 && hits.length < 500; i = low.indexOf(q, from)) {
        frag.append(text.slice(from, i));
        const m = document.createElement("mark"); m.className = "ra-hit"; m.textContent = text.slice(i, i + q.length); frag.append(m); hits.push(m);
        from = i + q.length;
      }
      frag.append(text.slice(from)); n.parentNode.replaceChild(frag, n);
    }
    none.hidden = hits.length > 0;
    if (hits.length) { const y = nowY(); show(Math.max(0, hits.findIndex((m) => topOf(m) >= y))); }
  };
  const openFind = () => { keep(); find.hidden = false; aids.classList.add("finding"); field.focus(); field.select(); if (field.value) search(); };
  const closeFind = () => { find.hidden = true; aids.classList.remove("finding"); clearHits(); none.hidden = true; };
  field.addEventListener("input", () => { clearTimeout(findTimer); findTimer = setTimeout(search, 160); }, { signal });
  find.addEventListener("submit", (e) => { e.preventDefault(); if (hits.length) show(at + 1); else search(); }, { signal });
  find.addEventListener("keydown", (e) => { if (e.key === "Escape") { e.preventDefault(); closeFind(); } else if (e.key === "Enter" && e.shiftKey) { e.preventDefault(); show(at - 1); } }, { signal });

  const lists = () => [...aids.querySelectorAll(".ra-list a"), ...article.querySelectorAll(".ra-list a")];
  document.addEventListener("click", (e) => {
    if (!e.target.closest?.(".ra, .pg-note")) return;
    const row = e.target.closest(".ra-list a");
    if (row) { e.preventDefault(); e.stopPropagation(); if (sheet?.open) sheet.close(); jump(row.dataset.sec); return; }
    if (e.target.closest(".ra-find-open")) { openFind(); return; }
    if (e.target.closest(".ra-find-x")) { closeFind(); return; }
    if (e.target.closest(".ra-find-next")) { show(at + 1); return; }
    if (e.target.closest(".ra-find-prev")) { show(at - 1); return; }
    if (e.target.closest(".ra-ask")) { dispatchEvent(new CustomEvent("cj-ask-about", { detail: { path, title } })); return; }
    if (e.target.closest(".ra-open")) { sheet.showModal(); sheet.querySelector(".on")?.scrollIntoView({ block: "center" }); return; }
    if (sheet && (e.target === sheet || e.target.closest(".ra-sheet [data-close]"))) { sheet.close(); return; }
    if (e.target.closest(".ra-top")) { keep(); goY(0); return; }
    if (e.target.closest(".ra-place-go")) { const y = was; place.hidden = true; was = null; if (y != null) goY(y); return; }
    if (e.target.closest(".ra-place-x")) { place.hidden = true; was = null; localStorage.removeItem(KEY(path)); return; }
    // A chapter capsule or a timestamp moves the page: the place is kept first.
    if (e.target.closest(".pg-opens a, .pg-time")) keep();
  }, { capture: true, signal });

  // The place from an earlier visit, offered once the page has its full height.
  let saved = null;
  try { saved = JSON.parse(localStorage.getItem(KEY(path)) || "null"); } catch { /* a place that can't be read is no place */ }
  if (resume && saved && saved.p > 0.02 && saved.p < 0.97) {
    setTimeout(() => {
      if (signal.aborted || nowY() > 200) return;
      const h = saved.h && document.getElementById(saved.h);
      const y = h ? topOf(h) + (saved.d || 0) : saved.p * fullY();
      offer(y, `Continue where you left off${h ? ` · ${h.textContent.trim()}` : ""}`);
    }, 700);
  }

  let timer = 0;
  const onScroll = () => {
    if (!article.isConnected) { live?.abort(); return; }
    const y = nowY(), full = Math.max(1, fullY()), p = Math.min(1, y / full);
    bar.style.transform = `scaleX(${p})`;
    top.hidden = y < innerHeight * 2;
    // Back at the kept place (or near it): the offer has done its work.
    if (was != null && !place.hidden && Math.abs(y - was) < 120 && place.dataset.armed) { place.hidden = true; was = null; }
    if (was != null && Math.abs(y - was) > 400) place.dataset.armed = "1";
    const cur = section(y);
    for (const a of lists()) { const on = !!cur && a.dataset.sec === cur.id; a.classList.toggle("on", on); if (on) a.setAttribute("aria-current", "location"); else a.removeAttribute("aria-current"); }
    if (open) open.querySelector("span").textContent = cur ? cur.textContent.trim() : "Contents";
    const toc = article.querySelector(".ra-toc .ra-list"), on = toc?.querySelector(".on");
    if (on && (on.offsetTop < toc.scrollTop || on.offsetTop + on.offsetHeight > toc.scrollTop + toc.clientHeight)) toc.scrollTop = on.offsetTop - toc.clientHeight / 2;
    clearTimeout(timer);
    timer = setTimeout(() => {
      if (signal.aborted) return;
      if (p >= 0.97 || y < innerHeight) { if (p >= 0.97) localStorage.removeItem(KEY(path)); return; }
      const h = section(y);
      try { localStorage.setItem(KEY(path), JSON.stringify({ p: Number(p.toFixed(4)), h: h?.id || "", d: h ? Math.round(y - topOf(h)) : 0, at: Date.now() })); } catch { /* storage full or off: nothing kept */ }
    }, 400);
  };
  addEventListener("scroll", onScroll, { passive: true, capture: true, signal });
  addEventListener("resize", onScroll, { passive: true, signal });
  onScroll();
}
