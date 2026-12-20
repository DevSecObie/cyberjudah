// search.cyberjudah.io: the static page in public/, plus /api/search, which asks the
// Meilisearch server (engine/meilisearch) with a search-only key. When that server cannot
// answer, /api/search says so with a 503 and the page searches the Pagefind index that
// data.cyberjudah.io publishes instead.

// Group order on the page. Books (library pages) are searchable with ?kind=book only.
export const KINDS = [
  ["verse", "Scripture"], ["class", "Classes"], ["captains", "15 Min w/ The Captains"],
  ["study", "4 Chapters a Day"], ["precept", "Precepts"], ["law", "Laws"], ["case", "Cases"],
  ["history", "Our Hidden History"], ["encyclopedia", "Encyclopedia"],
];
const ALL = new Set([...KINDS.map(([k]) => k), "book"]);
const NOTES = new Set(["class", "captains", "study", "history", "encyclopedia"]);

const SECURITY = {
  "content-security-policy": [
    "default-src 'self'",
    "script-src 'self' https://data.cyberjudah.io 'wasm-unsafe-eval'",
    "connect-src 'self' https://data.cyberjudah.io",
    "img-src 'self' data: https://data.cyberjudah.io https://img.youtube.com https://i.ytimg.com",
    "frame-src https://www.youtube-nocookie.com https://web.cyberjudah.io",
    "style-src 'self'",
    "frame-ancestors 'none'", "base-uri 'none'", "form-action 'self'",
  ].join("; "),
  "x-content-type-options": "nosniff",
  "referrer-policy": "strict-origin-when-cross-origin",
  "permissions-policy": "camera=(), microphone=(), geolocation=()",
};

const json = (body, status = 200, extra = {}) => new Response(JSON.stringify(body), {
  status, headers: { "content-type": "application/json; charset=utf-8", ...extra },
});

/** One Meilisearch query per group, or one paged query for a single kind. */
export function buildQueries(q, kind, page, opts = {}) {
  const base = { indexUid: "library", q, attributesToRetrieve: ["kind", "title", "url", "sub", "teacher", "date", "video"],
    attributesToCrop: ["text"], cropLength: 28, attributesToHighlight: ["text", "title"],
    highlightPreTag: "\u0001", highlightPostTag: "\u0002", showMatchesPosition: false };
  const who = opts.teacher ? ` AND teacher = "${opts.teacher.replace(/["\\]/g, "")}"` : "";
  const one = (k, limit, offset = 0) => ({ ...base, filter: `kind = ${k}${NOTES.has(k) ? who : ""}`, limit, offset,
    ...(NOTES.has(k) ? { distinct: "page", sort: [opts.sort === "new" ? "date:desc" : "rank:asc"] } : {}),
    ...(k === "class" ? { facets: ["teacher"] } : {}) });
  if (kind) return [one(kind, 20, page * 20)];
  return KINDS.map(([k]) => one(k, k === "verse" ? 5 : 4));
}

export function shape(results, kind) {
  const label = Object.fromEntries([...KINDS, ["book", "Books"]]);
  return results.map((r, i) => {
    const k = kind || KINDS[i][0];
    const teachers = Object.keys(r.facetDistribution?.teacher ?? {});
    return { kind: k, label: label[k], ...(teachers.length ? { teachers } : {}), total: r.estimatedTotalHits ?? r.totalHits ?? r.hits.length,
      hits: r.hits.map((h) => ({ title: h._formatted?.title ?? h.title, url: h.url, sub: h.sub || "",
        teacher: h.teacher || "", date: h.date || "", video: h.video || "", snippet: h._formatted?.text ?? "" })) };
  }).filter((g) => g.hits.length);
}

async function search(request, env, ctx) {
  const url = new URL(request.url);
  const q = (url.searchParams.get("q") || "").trim().slice(0, 200);
  const kind = url.searchParams.get("kind") || "";
  const sort = url.searchParams.get("sort") === "new" ? "new" : "";
  const teacher = (url.searchParams.get("teacher") || "").slice(0, 80);
  const page = Math.min(50, Math.max(0, Number.parseInt(url.searchParams.get("page") || "0", 10) || 0));
  if (!q) return json({ q, groups: [] });
  if (kind && !ALL.has(kind)) return json({ error: "unknown kind" }, 400);
  if (!env.MEILI_URL || !env.MEILI_SEARCH_KEY) return json({ error: "search server not configured" }, 503);

  const key = new Request(`https://search-cache/${encodeURIComponent(q.toLowerCase())}/${kind}/${page}/${sort}/${encodeURIComponent(teacher)}`);
  const cache = caches.default;
  const hit = await cache.match(key);
  if (hit) return hit;
  let res;
  try {
    res = await fetch(`${env.MEILI_URL.replace(/\/$/, "")}/multi-search`, {
      method: "POST", signal: AbortSignal.timeout(2500),
      headers: { authorization: `Bearer ${env.MEILI_SEARCH_KEY}`, "content-type": "application/json" },
      body: JSON.stringify({ queries: buildQueries(q, kind, page, { sort, teacher }) }),
    });
  } catch { return json({ error: "search server unreachable" }, 503); }
  if (!res.ok) return json({ error: `search server answered ${res.status}` }, 503);
  const data = await res.json();
  const out = json({ q, kind, page, groups: shape(data.results, kind) }, 200, { "cache-control": "public, max-age=300" });
  ctx.waitUntil(cache.put(key, out.clone()));
  return out;
}

import { ask } from "./ask.js";

// The Bible reader is the CyberJudah app's own (a Bible Strong fork), served here on this
// address, not framed and not redirected. Its pages and files come from the app's web build
// (the cyberjudah-web Worker, or APP_ORIGIN when that binding is absent, as in local dev),
// marked as the site's so the app shows only the reader with a Back to this site.
const APP_SEGMENTS = new Set([
  "_expo", "assets", "telegram.js", "manifest.webmanifest", "icon.png", "icon-192.png", "icon-512.png",
  "strong", "concordance", "concordance-by-book", "dictionary", "dictionnary-detail", "dictionnaire",
  "commentary", "commentary-chapter", "commentary-entry", "commentaries", "commentary-library",
  "nave", "nave-detail", "pericope", "passage-media", "passage-media-player", "passage-resources",
  "bible-view", "book-chapter", "book", "book-pdf", "link", "tag", "tags", "note", "entity-relations",
  "glossary-word", "law-section", "precept", "topic", "event", "timeline", "timeline-home", "case-study",
  "false-doctrine", "edit-study", "plan-entity", "published-note", "bible-compare-verses",
  "toggle-compare-verses", "bible-defaults", "bible-share-options", "bible-verse-links",
  "bible-verse-notes", "word-annotations", "lexique", "highlights", "bookmarks", "studies",
  "study-notes", "local-search", "downloads", "theme",
]);

export function isAppPath(pathname) {
  const parts = pathname.split("/").filter(Boolean);
  if (parts[0] === "bible") return parts.length >= 3; // /bible and /bible/<book> are the site's
  return parts.length > 0 && APP_SEGMENTS.has(parts[0]);
}

async function fromApp(request, env) {
  const url = new URL(request.url);
  const target = new URL(url.pathname + url.search, env.APP_ORIGIN || "https://web.cyberjudah.io");
  const init = { method: request.method, headers: request.headers, redirect: "manual" };
  const res = env.WEB_APP ? await env.WEB_APP.fetch(new Request(target, init)) : await fetch(target, init);
  const out = new Response(res.body, res);
  out.headers.delete("content-security-policy");
  out.headers.set("x-content-type-options", "nosniff");
  if (!(res.headers.get("content-type") || "").includes("text/html")) return out;
  return new HTMLRewriter()
    .on("head", { element(e) { e.prepend('<meta name="cyberjudah-site" content="search">', { html: true }); } })
    .transform(out);
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    let res;
    if (url.pathname === "/api/ask") {
      res = request.method === "POST" ? await ask(request, env, json) : json({ error: "method not allowed" }, 405);
    } else if (url.pathname === "/api/search") {
      res = request.method === "GET" ? await search(request, env, ctx) : json({ error: "method not allowed" }, 405);
    } else if (isAppPath(url.pathname)) {
      return fromApp(request, env);
    } else {
      res = await env.ASSETS.fetch(request);
    }
    res = new Response(res.body, res);
    for (const [k, v] of Object.entries(SECURITY)) res.headers.set(k, v);
    return res;
  },
};
