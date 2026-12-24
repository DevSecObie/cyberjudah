// Ask on the search page: search the library for the question, give the passages to a free
// Workers AI model with Ask CyberJudah's own rules, and stream the answer back.
// Keeps to the free daily allocation: a cap of answers a day (KV) and a few a minute per visitor.
import { SYSTEM } from "./ask-prompt.js";

export const MODEL = "@cf/google/gemma-4-26b-a4b-it";
const NOTES = ["class", "captains", "study", "history", "encyclopedia", "precept", "law", "case"];
const STOP = new Set("the a an and or of in on at to for by with from is are was were be been being it its this that these those i me my we our you your he she they them his her their what which who whom why how when where does do did can could would should say says said tell explain teach teaches taught mean means meaning bible scripture scriptures class classes library please about according".split(" "));

/** The question's words worth searching for. */
export function keywordsOf(q) {
  const words = (q.toLowerCase().match(/[a-z0-9']+/g) || []).filter((w) => w.length > 1 && !STOP.has(w));
  return [...new Set(words)].slice(0, 10).join(" ") || q;
}

/** Scripture and notes for the question, in one Meilisearch multi-search. */
export function askQueries(q) {
  const base = { indexUid: "library", q: keywordsOf(q), attributesToRetrieve: ["kind", "title", "url", "teacher", "date", "video"],
    attributesToCrop: ["text"], cropLength: 90, cropMarker: "…", showMatchesPosition: false };
  return [
    { ...base, filter: "kind = verse", limit: 6 },
    { ...base, filter: `kind IN [${NOTES.join(", ")}]`, distinct: "page", limit: 8 },
  ];
}

/** Numbered sources and the passages text the model reads. */
export function sourcesOf(results) {
  const sources = [];
  for (const r of results) for (const h of r.hits || []) {
    const text = (h._formatted?.text || "").replace(/\s+/g, " ").trim();
    if (!text) continue;
    sources.push({ n: sources.length + 1, kind: h.kind, title: h.title, url: h.url, teacher: h.teacher || "", date: h.date || "", video: h.video || "", text });
  }
  const passages = sources.map((s) => s.kind === "verse"
    ? `[${s.n}] Scripture, ${s.title} (KJV): ${s.text}`
    : `[${s.n}] ${s.title}${s.teacher ? `, taught by ${s.teacher}` : ""}${s.date ? `, ${s.date}` : ""}: ${s.text}`).join("\n\n");
  return { sources: sources.map(({ text, ...s }) => s), passages };
}

const ABOUT = /^\/(classes|captains|study|history|encyclopedia)\/[a-z0-9][a-z0-9/_-]{0,200}$/i;
const DATA = "https://data.cyberjudah.io";
const stamp = (t) => { const h = Math.floor(t / 3600), m = Math.floor((t % 3600) / 60), s = t % 60; return `${h ? `${h}:${String(m).padStart(2, "0")}` : m}:${String(s).padStart(2, "0")}`; };

/** One note cut into passages in its own order, each with its section and the moment it was said. */
export function chunksOf(md) {
  const blocks = String(md || "").replace(/<!--[\s\S]*?-->/g, "").split(/\n\s*\n/).map((b) => b.trim()).filter(Boolean);
  const chunks = [];
  let section = "", cur = null, last = 0;
  const flush = () => { if (cur && cur.text.trim()) chunks.push(cur); cur = null; };
  for (const b of blocks) {
    const h = /^#{1,4}\s+(.+)$/.exec(b);
    if (h) { flush(); section = h[1].replace(/[*_`]/g, "").trim(); continue; }
    const at = /[?&]t=(\d+)/.exec(b);
    // Links and markup are dropped: the model reads the words.
    const text = b.replace(/<[^>]+>/g, " ").replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1").replace(/[*_`>#]/g, "").replace(/\s+/g, " ").trim();
    if (!text) continue;
    if (cur && cur.text.length + text.length > 1100) flush();
    // A passage with no time of its own belongs to the moment before it.
    if (at) last = Number(at[1]);
    if (!cur) cur = { section, t: last, text: "" };
    cur.text += (cur.text ? " " : "") + text;
    if (cur.text.length > 1100) flush();
  }
  flush();
  return chunks;
}

/** The passages of one note that bear on the question (or a spread of the whole note), as numbered sources. */
export function aboutSources(note, path, q, budget = 11000) {
  const chunks = chunksOf(note.body);
  const words = keywordsOf(q).split(" ").filter((w) => w.length > 2 && !["summarize", "summary", "main", "points", "point", "class", "note", "notes", "opened", "remember"].includes(w));
  const scored = chunks.map((c, i) => { const low = c.text.toLowerCase(); return { c, i, score: words.reduce((n, w) => n + (low.split(w).length - 1), 0) }; });
  let pick = scored.filter((x) => x.score > 0).sort((a, b) => b.score - a.score || a.i - b.i);
  // A question about the class as a whole, or words it never says: an even spread from start to end.
  if (pick.length < 3) { const n = Math.min(chunks.length, 12), step = chunks.length / (n || 1); pick = [...pick, ...Array.from({ length: n }, (_, k) => scored[Math.floor(k * step)]).filter((x) => !pick.includes(x))]; }
  const kept = []; let size = 0;
  for (const x of pick) { if (size + x.c.text.length > budget) continue; kept.push(x); size += x.c.text.length; if (kept.length >= 14) break; }
  kept.sort((a, b) => a.i - b.i);
  const sources = kept.map((x, k) => ({ n: k + 1, kind: note.kind || "class", title: [x.c.section, x.c.t ? stamp(x.c.t) : ""].filter(Boolean).join(" · ") || note.title, url: x.c.t ? `${path}?t=${x.c.t}` : path, teacher: "", date: "", video: note.videoId || "", text: x.c.text }));
  const head = `These passages are all from one class: "${note.title}"${note.teacher ? `, taught by ${note.teacher}` : ""}${note.date ? `, ${note.date}` : ""}. Answer only from this class.`;
  const passages = `${head}\n\n${sources.map((s) => `[${s.n}] ${s.title}: ${s.text}`).join("\n\n")}`;
  return { sources: sources.map(({ text, ...s }) => s), passages };
}

export function messagesFor(q, passages, history = []) {
  const turns = history.slice(-4).flatMap((t) => [{ role: "user", content: String(t.q).slice(0, 300) }, { role: "assistant", content: String(t.a).slice(0, 2000) }]);
  return [
    { role: "system", content: SYSTEM },
    ...turns,
    { role: "user", content: `Passages from the library for this question:\n\n${passages || "(none found)"}\n\nQuestion: ${q}` },
  ];
}

/** The model's text from one streamed event, in either shape Workers AI sends. */
export function textOf(data) {
  if (!data || data === "[DONE]") return "";
  try { const j = JSON.parse(data); return j.response ?? j.choices?.[0]?.delta?.content ?? ""; } catch { return ""; }
}

/** Turns the model's event stream into lines of JSON: {t: text} …, then {done: true}. */
export function toLines(stream, first) {
  const enc = new TextEncoder(), dec = new TextDecoder();
  let buf = "";
  return stream.pipeThrough(new TransformStream({
    start(c) { c.enqueue(enc.encode(JSON.stringify(first) + "\n")); },
    transform(chunk, c) {
      buf += dec.decode(chunk, { stream: true });
      const events = buf.split("\n"); buf = events.pop();
      for (const e of events) { const t = e.startsWith("data:") ? textOf(e.slice(5).trim()) : ""; if (t) c.enqueue(enc.encode(JSON.stringify({ t }) + "\n")); }
    },
    flush(c) { const t = buf.startsWith("data:") ? textOf(buf.slice(5).trim()) : ""; if (t) c.enqueue(enc.encode(JSON.stringify({ t }) + "\n")); c.enqueue(enc.encode(JSON.stringify({ done: true }) + "\n")); },
  }));
}

const day = () => new Date().toISOString().slice(0, 10);

export async function ask(request, env, json) {
  if (!env.AI || !env.ASK_KV) return json({ error: "off" }, 503);
  let body; try { body = await request.json(); } catch { return json({ error: "bad request" }, 400); }
  const q = String(body?.q || "").trim().slice(0, 300);
  if (q.length < 2) return json({ error: "empty" }, 400);
  const history = Array.isArray(body?.history) ? body.history.filter((t) => t && t.q && t.a) : [];
  // A question about one class reads that class's own notes; any other address is refused.
  const about = body?.about === undefined ? "" : String(body.about).replace(/\/$/, "");
  if (about && (!ABOUT.test(about) || about.includes(".."))) return json({ error: "bad request" }, 400);
  if (!about && (!env.MEILI_URL || !env.MEILI_SEARCH_KEY)) return json({ error: "off" }, 503);

  const ip = request.headers.get("cf-connecting-ip") || "local";
  if (env.ASK_LIMIT) { const { success } = await env.ASK_LIMIT.limit({ key: ip }); if (!success) return json({ error: "slow" }, 429); }
  const cap = Number(env.ASK_DAILY_CAP || 0);
  const key = `answers:${day()}`;
  const used = Number(await env.ASK_KV.get(key)) || 0;
  if (!cap || used >= cap) return json({ error: "full" }, 429);
  await env.ASK_KV.put(key, String(used + 1), { expirationTtl: 3 * 86400 });

  let found;
  if (about) {
    try {
      const res = await fetch(`${DATA}/api/notes${about}.json`, { signal: AbortSignal.timeout(4000) });
      if (!res.ok) throw new Error(String(res.status));
      found = aboutSources(await res.json(), about, q);
    } catch { return json({ error: "search" }, 503); }
  } else try {
    const res = await fetch(`${env.MEILI_URL.replace(/\/$/, "")}/multi-search`, {
      method: "POST", signal: AbortSignal.timeout(3000),
      headers: { authorization: `Bearer ${env.MEILI_SEARCH_KEY}`, "content-type": "application/json" },
      body: JSON.stringify({ queries: askQueries(q) }),
    });
    if (!res.ok) throw new Error(String(res.status));
    found = sourcesOf((await res.json()).results);
  } catch { return json({ error: "search" }, 503); }

  let stream;
  try {
    stream = await env.AI.run(MODEL, { messages: messagesFor(q, found.passages, history), stream: true, max_tokens: 900,
      chat_template_kwargs: { enable_thinking: false } }, { rejectIfBusy: true });
  } catch { return json({ error: "busy" }, 503); }
  return new Response(toLines(stream, { sources: found.sources }), {
    headers: { "content-type": "application/x-ndjson; charset=utf-8", "cache-control": "no-store" },
  });
}
