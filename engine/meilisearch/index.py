#!/usr/bin/env python3
"""Load the published search index into Meilisearch, blue-green.

Reads the data set at DATA_ORIGIN (pointer.json, search-index/parts.json and its SQL
parts, api/notes/index.json), fills the spare index `library_next`, checks that every row
arrived, then swaps it with the live index `library` in one step. The old copy stays in
`library_next` until the next run, so `index.py --rollback` swaps straight back.

Standard library only. Settings come from the environment (see setup.sh):
  MEILI_URL         default http://127.0.0.1:7700
  MEILI_MASTER_KEY  required
  DATA_ORIGIN       default https://data.cyberjudah.io
  STATE_DIR         default /var/lib/cyberjudah-search (remembers the last build loaded)
"""
import gzip, json, os, re, sqlite3, sys, time, urllib.request

MEILI = os.environ.get("MEILI_URL", "http://127.0.0.1:7700").rstrip("/")
KEY = os.environ.get("MEILI_MASTER_KEY", "")
DATA = os.environ.get("DATA_ORIGIN", "https://data.cyberjudah.io").rstrip("/")
STATE = os.environ.get("STATE_DIR", "/var/lib/cyberjudah-search")
LIVE, SPARE = "library", "library_next"
UA = {"User-Agent": "cyberjudah-search-indexer"}

# Bishops first, in their order, then Deacons, then Captains; Zakai always last.
BISHOPS = ["nathanyel", "yawasap", "kani"]


def rank(teacher):
    t = (teacher or "").lower()
    if "zakai" in t:
        return 9
    for i, b in enumerate(BISHOPS):
        if "bishop" in t and b in t:
            return 1 + i
    if "bishop" in t:
        return 4
    if "deacon" in t:
        return 5
    if "captain" in t:
        return 6
    return 7 if t else 8


def fetch(url, raw=False):
    with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=120) as r:
        body = r.read()
    return body if raw else json.loads(body)


def meili(method, path, body=None):
    data = None if body is None else json.dumps(body).encode()
    req = urllib.request.Request(MEILI + path, data=data, method=method, headers={
        "Authorization": f"Bearer {KEY}", "Content-Type": "application/json"})
    try:
        with urllib.request.urlopen(req, timeout=300) as r:
            text = r.read()
    except urllib.error.HTTPError as e:
        if e.code == 404 and method in ("GET", "DELETE"):
            return None
        raise SystemExit(f"Meilisearch {method} {path}: {e.code} {e.read()[:500]!r}")
    return json.loads(text) if text else {}


def wait(task):
    uid = task["taskUid"]
    while True:
        t = meili("GET", f"/tasks/{uid}")
        if t["status"] in ("succeeded", "failed", "canceled"):
            if t["status"] != "succeeded":
                raise SystemExit(f"task {uid} {t['status']}: {t.get('error')}")
            return t
        time.sleep(1)


def rows():
    """Every search_docs row of the published build, joined to its note's teacher and date."""
    parts = fetch(f"{DATA}/search-index/parts.json")
    db = sqlite3.connect(":memory:")
    db.execute("CREATE TABLE search_docs(kind, title, url, sub, text, book, chapter)")
    for p in parts["parts"]:
        sql = gzip.decompress(fetch(f"{DATA}/search-index/{p['file']}", raw=True)).decode()
        # The parts create an FTS5 table for D1; here a plain table is enough.
        sql = re.sub(r"DROP TABLE IF EXISTS search_docs;|CREATE VIRTUAL TABLE search_docs[^;]*;", "", sql)
        db.executescript(sql)
    notes = {n["url"]: n for n in fetch(f"{DATA}/api/notes/index.json")}
    out = []
    for i, (kind, title, url, sub, text, book, chapter) in enumerate(
            db.execute("SELECT kind, title, url, sub, text, book, chapter FROM search_docs ORDER BY rowid")):
        n = notes.get(url.split("#")[0], {})
        teacher = n.get("teacher") or ""
        out.append({
            "id": i + 1, "kind": kind, "title": title, "url": url, "page": url.split("#")[0], "sub": sub or "", "text": text or "",
            "book": book or None, "chapter": chapter if chapter not in ("", None) else None,
            "teacher": teacher, "date": n.get("date") or None, "series": n.get("series") or None,
            "video": n.get("videoId") or None,
            "rank": rank(teacher),
        })
    return parts, out


SETTINGS = {
    "searchableAttributes": ["title", "text", "sub", "teacher"],
    "filterableAttributes": ["page", "kind", "book", "chapter", "teacher", "series", "rank"],
    "sortableAttributes": ["date", "rank"],
    "displayedAttributes": ["id", "kind", "title", "url", "page", "sub", "text", "book", "chapter", "teacher", "date", "series", "video"],
    # Meilisearch's own order, then the Bishops-first rank breaks ties.
    # A note is indexed in pieces; a search can pass distinct: "page" to get each note once.
    "rankingRules": ["words", "typo", "proximity", "attribute", "sort", "exactness", "rank:asc"],
    "pagination": {"maxTotalHits": 5000},
    # Names are short (Edom, Esau, Dan): allow one typo from four letters.
    "typoTolerance": {"minWordSizeForTypos": {"oneTypo": 4, "twoTypos": 8}},
}


def load():
    pointer = fetch(f"{DATA}/pointer.json")
    os.makedirs(STATE, exist_ok=True)
    mark = os.path.join(STATE, "build")
    if "--force" not in sys.argv and os.path.exists(mark) and open(mark).read().strip() == pointer["build"]:
        print(f"build {pointer['build']} already live; nothing to do")
        return
    parts, docs = rows()
    if len(docs) != parts["rows"]:
        raise SystemExit(f"read {len(docs)} rows but parts.json says {parts['rows']}; live index untouched")
    if meili("GET", f"/indexes/{SPARE}"):
        wait(meili("DELETE", f"/indexes/{SPARE}"))
    wait(meili("POST", "/indexes", {"uid": SPARE, "primaryKey": "id"}))
    wait(meili("PATCH", f"/indexes/{SPARE}/settings", SETTINGS))
    for i in range(0, len(docs), 5000):
        wait(meili("POST", f"/indexes/{SPARE}/documents", docs[i:i + 5000]))
    got = meili("GET", f"/indexes/{SPARE}/stats")["numberOfDocuments"]
    if got != len(docs):
        raise SystemExit(f"spare index holds {got} of {len(docs)} rows; live index untouched")
    probe = meili("POST", f"/indexes/{SPARE}/search", {"q": "In the beginning God created", "filter": "kind = verse", "limit": 1})
    if not probe["hits"] or probe["hits"][0]["url"] != "/bible/genesis/1#v1":
        raise SystemExit("spare index failed the Genesis 1:1 check; live index untouched")
    if not meili("GET", f"/indexes/{LIVE}"):
        wait(meili("POST", "/indexes", {"uid": LIVE, "primaryKey": "id"}))
    wait(meili("POST", "/swap-indexes", [{"indexes": [LIVE, SPARE]}]))
    open(mark, "w").write(pointer["build"])
    print(f"build {pointer['build']}: {got} rows live in `{LIVE}`; previous copy kept in `{SPARE}`")


def rollback():
    spare = meili("GET", f"/indexes/{SPARE}/stats")
    if not spare or not spare["numberOfDocuments"]:
        raise SystemExit("no previous copy to roll back to")
    wait(meili("POST", "/swap-indexes", [{"indexes": [LIVE, SPARE]}]))
    mark = os.path.join(STATE, "build")
    if os.path.exists(mark):
        os.remove(mark)  # the next run reloads the newest build
    print(f"swapped `{LIVE}` and `{SPARE}` back")


if __name__ == "__main__":
    if not KEY:
        raise SystemExit("MEILI_MASTER_KEY is not set")
    rollback() if "--rollback" in sys.argv else load()
