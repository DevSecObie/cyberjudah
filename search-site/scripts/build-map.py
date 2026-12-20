"""Builds public/map/base.json: the land, lakes and rivers of the Bible lands as SVG paths,
from Natural Earth 1:50m (public domain, naturalearthdata.com), for the place pages' maps.

    python3 search-site/scripts/build-map.py <ne_50m_land.geojson> <ne_50m_lakes.geojson> <ne_50m_rivers_lake_centerlines.geojson>

Projection: equirectangular, x scaled by cos(31 deg) so the region keeps its shape;
x = (lon - W) * K * COS, y = (N - lat) * K. pages.js uses the same numbers to place a pin.
"""
import json, math, sys

W, E, S, N = -12.0, 64.0, 6.0, 48.0   # Spain to Persia, Ethiopia to the Black Sea
K, COS = 10.0, math.cos(math.radians(31))
TOL = 0.04                             # drop points closer than this (degrees)

def xy(lon, lat):
    return round((lon - W) * K * COS, 1), round((N - lat) * K, 1)

def inside_box(coords):
    lons = [c[0] for c in coords]; lats = [c[1] for c in coords]
    return max(lons) >= W - 2 and min(lons) <= E + 2 and max(lats) >= S - 2 and min(lats) <= N + 2

def thin(coords):
    out = [coords[0]]
    for c in coords[1:]:
        if abs(c[0] - out[-1][0]) + abs(c[1] - out[-1][1]) >= TOL:
            out.append(c)
    return out

def rings(geom):
    t, cs = geom["type"], geom["coordinates"]
    if t == "Polygon": return cs
    if t == "MultiPolygon": return [r for p in cs for r in p]
    if t == "LineString": return [cs]
    if t == "MultiLineString": return cs
    return []

def path(fn, closed, min_pts=3):
    d = []
    for f in json.load(open(fn))["features"]:
        for r in rings(f["geometry"]):
            if len(r) < 2 or not inside_box(r): continue
            r = thin(r)
            if len(r) < min_pts: continue
            pts = [xy(*c[:2]) for c in r]
            d.append("M" + " ".join(f"{x:g} {y:g}" for x, y in pts) + ("Z" if closed else ""))
    return "".join(d)

land, lakes, rivers = sys.argv[1:4]
w, h = xy(E, S)
out = {"source": "Natural Earth 1:50m, public domain", "box": {"west": W, "east": E, "south": S, "north": N, "k": K, "cos": COS},
       "width": w, "height": h, "land": path(land, True), "lakes": path(lakes, True), "rivers": path(rivers, False, 2)}
json.dump(out, open("search-site/public/map/base.json", "w"), separators=(",", ":"))
print({k: len(v) if isinstance(v, str) else v for k, v in out.items() if k in ("land", "lakes", "rivers", "width", "height")})
