#!/usr/bin/env python3
"""Fold the files that parallel harvest shards wrote into this checkout.

    python3 scripts/history/merge_shards.py SHARDS_DIR

SHARDS_DIR holds one folder per shard, each a copy of the repository paths that shard
changed (as harvest.py wrote them without --push). Every shard started from the same main,
so each kind of file merges without conflict:

- .tsv files are append-only: lines a shard added are appended once, in shard order.
- data/sources/class-broadcasts.json is a map by video id: the shards' rows are merged in.
- everything else (one transcript per video, completion markers) is a new file per id: copied.

Paths are checked to stay inside the allowed folders, so an artifact can't write elsewhere.
"""

import json
import os
import shutil
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
ALLOWED = ("blog/", "captains/", "history/", "data/sources/class-broadcasts.json", "dashboard/completed-sources/")
BROADCASTS = "data/sources/class-broadcasts.json"


def allowed(rel):
    rel = rel.replace(os.sep, "/")
    if rel.startswith("/") or ".." in rel.split("/"):
        return False
    return any(rel == a or rel.startswith(a) for a in ALLOWED if a.endswith("/")) or rel == BROADCASTS


def lines(path):
    if not os.path.exists(path):
        return []
    with open(path, encoding="utf-8") as f:
        return f.read().splitlines()


def main():
    shards = sys.argv[1]
    copied = appended = merged = 0
    for shard in sorted(os.listdir(shards)):
        base = os.path.join(shards, shard)
        if not os.path.isdir(base):
            continue
        for dirpath, _, files in os.walk(base):
            for name in files:
                src = os.path.join(dirpath, name)
                rel = os.path.relpath(src, base).replace(os.sep, "/")
                if os.path.islink(src) or not allowed(rel):
                    print(f"skipped {shard}: {rel}", flush=True)
                    continue
                dst = os.path.join(ROOT, rel)
                os.makedirs(os.path.dirname(dst), exist_ok=True)
                if rel.endswith(".tsv"):
                    have = lines(dst)
                    seen = set(have)
                    new = [l for l in lines(src) if l not in seen]
                    if new:
                        with open(dst, "a", encoding="utf-8") as f:
                            if have and not open(dst, "rb").read().endswith(b"\n"):
                                f.write("\n")
                            f.write("\n".join(new) + "\n")
                        appended += len(new)
                elif rel == BROADCASTS:
                    rows = json.load(open(dst, encoding="utf-8")) if os.path.exists(dst) else {}
                    rows.update(json.load(open(src, encoding="utf-8")))
                    with open(dst, "w", encoding="utf-8") as f:
                        f.write(json.dumps(dict(sorted(rows.items())), indent=2) + "\n")
                    merged += 1
                else:
                    shutil.copyfile(src, dst)
                    copied += 1
    print(f"merged shards: {copied} files copied, {appended} lines appended, {merged} broadcast maps merged")


if __name__ == "__main__":
    sys.exit(main())
