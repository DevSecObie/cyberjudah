// Export: any page of the site as a PDF (the browser's own Save as PDF, through a print layout),
// as Markdown or plain text, copied, or shared. Everything is made in the browser from the page
// as it is drawn, so an export always matches what the reader sees.

const ICON = `<svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 15V4m0 0L8 8m4-4 4 4M5 14v4a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-4"/></svg>`;
const SKIP = ".pg-video, .ra, .ra-stick, .ra-tools, .bkr-bar, .bkr-rail, .bk-ask, .bk-acts, .bk-play, .bk-nav, .ct-tools, .ct-jump, .pg-export, .hm-ex-at svg, script, style, button, dialog, iframe, svg, input, select";

// The page's words as Markdown: headings, paragraphs, lists, quotes and links.
export function toMarkdown(root) {
  const out = [];
  const inline = (node) => {
    let s = "";
    for (const n of node.childNodes) {
      if (n.nodeType === 3) { s += n.nodeValue.replace(/\s+/g, " "); continue; }
      if (n.nodeType !== 1 || n.matches(SKIP) || n.hidden) continue;
      const t = n.tagName, inner = inline(n);
      if (!inner.trim() && t !== "BR") continue;
      if (t === "A" && n.getAttribute("href")) s += `[${inner.trim()}](${new URL(n.getAttribute("href"), location.href).href})`;
      else if (t === "B" || t === "STRONG") s += `**${inner.trim()}**`;
      else if (t === "EM" || t === "I" || t === "Q") s += `*${inner.trim()}*`;
      else if (t === "SUP") s += `^${inner.trim()} `;
      else if (t === "BR") s += "\n";
      else if (t === "SMALL" || t === "SPAN" && n.classList.contains("ct-side")) s += ` (${inner.trim()})`;
      else s += inner;
    }
    return s;
  };
  const BLOCK = new Set(["P", "LI", "BLOCKQUOTE", "H1", "H2", "H3", "H4", "FIGCAPTION", "DT", "DD"]);
  const walk = (node) => {
    for (const n of node.children) {
      if (n.matches(SKIP) || n.hidden) continue;
      const t = n.tagName;
      if (/^H[1-4]$/.test(t)) { const x = inline(n).trim(); if (x) out.push(`${"#".repeat(Number(t[1]))} ${x}`); }
      else if (t === "P" || t === "FIGCAPTION") { const x = inline(n).trim(); if (x) out.push(x); }
      else if (t === "BLOCKQUOTE") { const x = inline(n).trim(); if (x) out.push(x.split("\n").map((l) => `> ${l}`).join("\n")); }
      else if (t === "LI") { if ([...n.children].some((c) => BLOCK.has(c.tagName) || c.tagName === "UL" || c.tagName === "OL" || c.tagName === "DIV")) walk(n); else { const x = inline(n).trim(); if (x) out.push(`- ${x}`); } }
      else if (t === "A" && !n.querySelector("p, h2, h3, li")) { const x = inline(n).trim(); if (x) out.push(`- [${x.replace(/\s+/g, " ")}](${n.href})`); }
      else if (t === "IMG") { if (n.alt) out.push(`*${n.alt}*`); }
      else walk(n);
    }
  };
  walk(root);
  return out.join("\n\n").replace(/\n{3,}/g, "\n\n").trim();
}
const plain = (md) => md.replace(/\[([^\]]+)\]\([^)]+\)/g, "$1").replace(/^#{1,4} /gm, "").replace(/\*\*([^*]+)\*\*/g, "$1").replace(/\*([^*\n]+)\*/g, "$1").replace(/^> /gm, "").replace(/\^(\d+) /g, "$1 ");
const fileName = (title) => (String(title).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 80) || "cyberjudah");
function save(name, text, type) {
  const url = URL.createObjectURL(new Blob([text], { type })), a = document.createElement("a");
  a.href = url; a.download = name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 2000);
}

let sheet;
function menu(article) {
  const title = (article.matches(".bb-text") ? document.title.replace(/ · CyberJudah$/, "") : article.querySelector("h1")?.textContent.trim()) || document.title.replace(/ · CyberJudah$/, "");
  const source = `${location.origin}${location.pathname}`;
  const doc = () => `${article.exportMd ? article.exportMd() : toMarkdown(article)}\n\n---\nSource: ${source}\n`;
  if (!sheet) {
    sheet = document.createElement("dialog"); sheet.className = "pg-sheet ex-sheet";
    sheet.addEventListener("click", (e) => { if (e.target === sheet || e.target.closest("[data-close]")) sheet.close(); });
    document.getElementById("app").append(sheet);
  }
  const row = (act, label, sub, d) => `<button type="button" class="ex-row" data-act="${act}"><svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="${d}"/></svg><span><b>${label}</b><small>${sub}</small></span></button>`;
  sheet.innerHTML = `<div class="pg-sheet-in"><header class="pg-sheet-head"><span class="pg-sheet-grab" aria-hidden="true"></span><h2>Export</h2><button type="button" class="pg-sheet-x" data-close aria-label="Close">✕</button></header>
    <div class="ex-list">${row("pdf", "Save as PDF", "Opens print, where you can save a PDF or print it", "M7 3h7l5 5v13H7zM14 3v5h5M10 13h6M10 17h6")}
    ${row("md", "Download as Markdown", "For Obsidian, Notion and other note apps", "M4 6h16v12H4zM7 15V9l2.5 3L12 9v6M15 12l2 3 2-3M17 9v6")}
    ${row("txt", "Download as plain text", "Just the words", "M6 4h12v16H6zM9 9h6M9 13h6M9 17h3")}
    ${row("copy", "Copy the text", "Paste it anywhere", "M9 9h10v11H9zM5 15V4h10")}
    ${row("link", "Copy the link", "A link straight to this page", "M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1")}
    ${navigator.share ? row("share", "Share", "Send this page to someone", "M12 15V4m0 0L8 8m4-4 4 4M5 14v4a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-4") : ""}</div>
    <p class="ex-said" role="status" aria-live="polite"></p></div>`;
  const said = sheet.querySelector(".ex-said");
  sheet.querySelector(".ex-list").onclick = async (e) => {
    const act = e.target.closest("[data-act]")?.dataset.act; if (!act) return;
    try {
      if (act === "pdf") { sheet.close();
        // Scanned pages load as they come into view; a PDF needs all of them first.
        const imgs = [...article.querySelectorAll("img")]; imgs.forEach((i) => { i.loading = "eager"; });
        await Promise.race([Promise.all(imgs.map((i) => i.complete ? 0 : new Promise((ok) => { i.onload = i.onerror = ok; }))), new Promise((ok) => setTimeout(ok, 8000))]);
        print(); return; }
      if (act === "md") { save(`${fileName(title)}.md`, doc(), "text/markdown;charset=utf-8"); said.textContent = "Downloaded."; }
      if (act === "txt") { save(`${fileName(title)}.txt`, plain(doc()), "text/plain;charset=utf-8"); said.textContent = "Downloaded."; }
      if (act === "copy") { await navigator.clipboard.writeText(plain(doc())); said.textContent = "Copied."; }
      if (act === "link") { await navigator.clipboard.writeText(location.href); said.textContent = "Link copied."; }
      if (act === "share") { await navigator.share({ title, url: location.href }); }
    } catch (err) { if (err?.name !== "AbortError") said.textContent = "That didn't work here. Try another choice."; }
  };
  sheet.showModal();
}

// Put the Export button on a drawn page.
export function addExport(el) {
  const article = el.querySelector("article.pg, article.bb-text");
  if (!article || el.querySelector(".pg-export") || document.title.startsWith("Not found")) return;
  const b = document.createElement("button");
  b.type = "button"; b.className = "pg-export"; b.setAttribute("aria-label", "Export this page"); b.innerHTML = `${ICON}<span>Export</span>`;
  b.addEventListener("click", () => menu(article));
  article.dataset.source = `${location.host}${location.pathname}`;
  if (article.matches(".bb-text")) {
    // The Bible reader: the chapter as numbered verses.
    article.exportMd = () => `# ${article.querySelector("h1").textContent} ${article.querySelector(".bb-head p").textContent.replace(/\D+/g, "")}\n\nKing James Version\n\n${[...article.querySelectorAll(".bb-v")].map((v) => `${v.dataset.v} ${v.querySelector(".bb-t").textContent.replace(/\s+/g, " ").trim()}`).join("\n\n")}`;
    b.classList.add("bb-export"); el.querySelector(".bb-bar").append(b); return;
  }
  (article.querySelector(".pg-head, .bk-top-in, .bkr-bar") || article).append(b);
}
