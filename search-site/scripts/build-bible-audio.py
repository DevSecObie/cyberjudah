"""Build public/bible-audio.json: the chapters that have a human King James recording with verse timings.

Reads the timing files under data/audio/kjv/<reader>/<book>/<chapter>.json and keeps, per chapter,
the recording's path, the reader's name and each verse's start and end in seconds.

  python3 scripts/build-bible-audio.py
"""
import json, pathlib
root = pathlib.Path(__file__).resolve().parents[2] / "data" / "audio" / "kjv"
out = {}
for f in sorted(root.glob("*/*/*.json")):
    d = json.loads(f.read_text())
    if not d.get("audio") or not d.get("verses"): continue
    out[f"{f.parent.name}/{f.stem}"] = {"a": d["audio"], "r": d.get("reader", ""), "v": [[v[0], round(v[1], 2), round(v[2], 2)] for v in d["verses"]]}
dest = pathlib.Path(__file__).resolve().parents[1] / "public" / "bible-audio.json"
dest.write_text(json.dumps(out, separators=(",", ":")))
print("chapters", len(out))
