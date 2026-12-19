# Meilisearch search server

A Meilisearch instance that holds the same library as the site's D1 search (`search_docs`),
with typo tolerance, filters (kind, book, chapter, teacher, series) and results as you type.
The site's D1 search stays as the fallback.

| File | What it does |
|---|---|
| `setup.sh` | One-time setup on an Ubuntu server, as root. Runs Meilisearch in Docker on `127.0.0.1:7700` only, keeps the master key in `/opt/cyberjudah-search/.env`, installs `index.py` with an hourly systemd timer, and prints a search-only key. Safe to run again. |
| `index.py` | Loads the newest published data build (`pointer.json`, `search-index/`, `api/notes/index.json`) into the spare index `library_next`, checks the row count and a Genesis 1:1 probe, then swaps it with `library` in one step. Does nothing when the live build is already loaded. `--force` reloads; `--rollback` swaps the previous copy back. |

## Documents

One document per `search_docs` row: `kind`, `title`, `url`, `page` (the url without its
anchor), `sub`, `text`, `book`, `chapter`, plus the note's `teacher`, `date` and `series`, and
`rank` (Bishops Nathanyel, Yawasap, Kani, then other Bishops, Deacons, Captains; Zakai last),
which breaks ties after Meilisearch's own ranking rules and can be sorted on.

A note is indexed in pieces, so a search that should list each note once passes
`"distinct": "page"`.

## Reaching it

Nothing listens on a public port. Expose it through a Cloudflare Tunnel whose public hostname
points at `http://localhost:7700`. Browsers use the search-only key, which can only search
`library`; the master key never leaves the server.

## Operating

```sh
systemctl list-timers cyberjudah-search-index.timer   # next run
journalctl -u cyberjudah-search-index.service -n 20    # last loads
set -a; . /opt/cyberjudah-search/.env; set +a
python3 -I /opt/cyberjudah-search/index.py --rollback  # previous copy back
```
