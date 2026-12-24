"""Build public/red-letter.json: where the words of Jesus Christ fall in each verse.

Source: the King James Version in OSIS form (public domain) from the open-bibles collection,
which marks those words with <q who="Jesus">. Each verse gets ranges of word positions
(counting the words of our own verse text, split on spaces) so the reader can colour them.

  python3 scripts/build-red-letter.py path/to/eng-kjv.osis.xml
"""
import json, re, sys, difflib, urllib.request
API = "https://data.cyberjudah.io/api/kjv"
BOOKS = {"Matt": "matthew", "Mark": "mark", "Luke": "luke", "John": "john", "Acts": "acts", "1Cor": "1-corinthians",
         "2Cor": "2-corinthians", "1Tim": "1-timothy", "Rev": "revelation"}
norm = lambda w: re.sub(r"[^a-z0-9]", "", w.lower().replace("’", "").replace("'", ""))

def marked(path):
    """{(slug, chapter, verse): [(word, red), ...]} for every verse with marked words."""
    x = open(path, encoding="utf-8").read()
    x = re.sub(r"<note\b.*?</note>", "", x, flags=re.S); x = re.sub(r"<title\b.*?</title>", "", x, flags=re.S)
    out, cur, red, buf = {}, None, set(), []
    for tag, text in re.findall(r"(<[^>]+>)|([^<]+)", x):
        if text:
            if cur: buf.append((text, bool(red)))
            continue
        m = re.match(r'<verse\b[^>]*osisID="(\w+)\.(\d+)\.(\d+)"', tag)
        if m: cur = (m[1], int(m[2]), int(m[3])); buf = []; continue
        if tag.startswith("<verse") and "eID=" in tag:
            if cur and cur[0] in BOOKS and any(r for _, r in buf):
                words = [(w, r) for t, r in buf for w in t.split()]
                out[(BOOKS[cur[0]], cur[1], cur[2])] = words
            cur = None; continue
        m = re.match(r'<q\b[^>]*who="Jesus"[^>]*sID="([^"]+)"', tag) or re.match(r'<q\b[^>]*sID="([^"]+)"[^>]*who="Jesus"', tag)
        if m: red.add(m[1]); continue
        m = re.match(r'<q\b[^>]*eID="([^"]+)"', tag)
        if m: red.discard(m[1])
    return out

def main(path):
    src = marked(path); chapters = {}
    for (slug, ch, v), words in src.items(): chapters.setdefault((slug, ch), {})[v] = words
    out, skipped = {}, 0
    for (slug, ch), verses in sorted(chapters.items()):
        ours = {x["verse"]: x["text"].split() for x in json.load(urllib.request.urlopen(urllib.request.Request(f"{API}/{slug}/{ch}.json", headers={"User-Agent": "curl/8"})))["verses"]}
        for v, words in sorted(verses.items()):
            mine = ours.get(v)
            if not mine: skipped += 1; continue
            a = [norm(w) for w, _ in words]; b = [norm(w) for w in mine]; flags = [False] * len(b)
            if a == b: flags = [r for _, r in words]
            else:
                for tag, i1, i2, j1, j2 in difflib.SequenceMatcher(None, a, b, autojunk=False).get_opcodes():
                    if tag == "equal":
                        for k in range(i2 - i1): flags[j1 + k] = words[i1 + k][1]
                    elif tag == "replace":
                        for j in range(j1, j2): flags[j] = words[min(i2 - 1, i1 + j - j1)][1]
                    elif tag == "insert" and 0 < j1 and j2 < len(b):
                        for j in range(j1, j2): flags[j] = flags[j1 - 1]
            runs, start = [], None
            for i, f in enumerate(flags + [False]):
                if f and start is None: start = i
                elif not f and start is not None: runs.append([start, i - 1]); start = None
            if runs: out.setdefault(f"{slug}/{ch}", {})[str(v)] = runs
    json.dump(out, open("public/red-letter.json", "w"), separators=(",", ":"))
    print("chapters", len(out), "verses", sum(len(x) for x in out.values()), "skipped", skipped)

if __name__ == "__main__": main(sys.argv[1])
