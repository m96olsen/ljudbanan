#!/usr/bin/env python3
"""
Exporterar ett område (t.ex. 5x5 km) från Lantmäteriets öppna data till två kompakta
rutnät som ljudbanan.se läser:

  hojd/<namn>.json + .bin   markhöjd (Markhöjdmodell, STAC dtm-cog)
  trad/<namn>.json + .bin   trädhöjd över mark (Laserdata Nedladdning skog, STAC dsm-skoglig-copc)

Trädhöjden räknas som i Buller3 (se omrade_berakning.py). Körs normalt på GitHub Actions
(workflow "Exportera område"), men går också att köra lokalt.

Beroenden:  pip install requests rasterio pyproj numpy "laspy[lazrs]"
Inloggning: fil med användarnamn på rad 1 och lösenord på rad 2 (--inloggning).

Exempel:
  python export_omrade.py --namn gpssk --lat 57.671506 --lon 11.943388 --halvsida 2500 --steg 2
"""
import argparse
import math
import os
import sys

import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from omrade_berakning import blockmedel, skriv_rutnat, tradhojd  # noqa: E402

STAC = "https://api.lantmateriet.se/stac-hojd/v1"
DTM = "dtm-cog"
LASER = "dsm-skoglig-copc"
VEG_KLASSER = [1, 3, 4, 5]          # oklassat + ev. vegetationsklasser (data har oftast bara 1/2/7)


def las_inloggning(sokvag):
    with open(sokvag, encoding="utf-8") as f:
        rader = [r.strip() for r in f if r.strip()]
    if len(rader) < 2:
        sys.exit("Inloggningsfilen måste ha användarnamn på rad 1 och lösenord på rad 2.")
    return rader[0], rader[1]


def lm_session(auth):
    """Session som behåller inloggningen vid omdirigering inom lantmateriet.se (som i Buller3)."""
    import requests
    from urllib.parse import urlparse

    class S(requests.Session):
        def rebuild_auth(self, prep, resp):
            host = urlparse(prep.url).hostname or ""
            if host == "lantmateriet.se" or host.endswith(".lantmateriet.se"):
                return
            super().rebuild_auth(prep, resp)

    s = S()
    s.auth = auth
    return s


def sok(session, samling, wgs_bbox):
    r = session.get(f"{STAC}/search", timeout=60, params={
        "collections": samling, "bbox": ",".join(f"{v:.6f}" for v in wgs_bbox), "limit": 100})
    r.raise_for_status()
    return r.json().get("features", [])


def cog_href(item):
    a = item.get("assets", {})
    for k in ("data", "dtm", "tif", "geotiff"):
        if k in a:
            return a[k]["href"]
    for v in a.values():
        if v.get("href", "").lower().split("?")[0].endswith((".tif", ".tiff", ".cog")):
            return v["href"]
    raise RuntimeError(f"Ingen GeoTIFF i ruta {item.get('id')}")


def laser_href(item):
    for v in item.get("assets", {}).values():
        h, t = v.get("href", ""), v.get("type", "")
        if h.lower().split("?")[0].endswith((".laz", ".las")) or "laszip" in t or "copc" in t:
            return h
    raise RuntimeError(f"Ingen LAZ-fil i laserruta {item.get('id')}")


def ladda_ner(session, url, mapp):
    os.makedirs(mapp, exist_ok=True)
    lokal = os.path.join(mapp, url.split("?")[0].replace("https://", "").replace("/", "_"))
    if os.path.exists(lokal) and os.path.getsize(lokal) > 0:
        return lokal
    print(f"  laddar ner {url.split('/')[-1].split('?')[0]} …", flush=True)
    with session.get(url, stream=True, timeout=900) as r:
        if r.status_code != 200:
            raise RuntimeError(f"HTTP {r.status_code} vid nedladdning – kontrollera inloggning/behörighet")
        tmp = lokal + ".part"
        with open(tmp, "wb") as f:
            for bit in r.iter_content(1 << 20):
                f.write(bit)
    os.replace(tmp, lokal)
    print(f"  klar ({os.path.getsize(lokal) / 1e6:.0f} MB)", flush=True)
    return lokal


def main():
    ap = argparse.ArgumentParser(description="Exportera markhöjd och trädhöjd för ett område")
    ap.add_argument("--namn", required=True)
    ap.add_argument("--lat", type=float, required=True)
    ap.add_argument("--lon", type=float, required=True)
    ap.add_argument("--halvsida", type=float, default=2500, help="halva sidan i meter (2500 = 5x5 km)")
    ap.add_argument("--steg", type=int, default=2, help="utrutnätets upplösning i hela meter")
    ap.add_argument("--inloggning", default="inloggning.txt")
    ap.add_argument("--cache", default="lm_cache")
    ap.add_argument("--ut", default="ut", help="utmapp; skriver ut/hojd/ och ut/trad/")
    ap.add_argument("--utan-skog", action="store_true", help="bara markhöjd, ingen laserdata")
    ap.add_argument("--behall-laser", action="store_true", help="radera inte laserfiler efter läsning")
    args = ap.parse_args()

    import rasterio
    from rasterio.enums import Resampling
    from rasterio.merge import merge
    from pyproj import Transformer

    till_sweref = Transformer.from_crs(4326, 3006, always_xy=True)
    till_wgs = Transformer.from_crs(3006, 4326, always_xy=True)

    k = args.steg
    halv = int(math.ceil(args.halvsida / k) * k)
    ec, nc = till_sweref.transform(args.lon, args.lat)
    e_min = int(math.floor(ec)) - halv
    n_max = int(math.ceil(nc)) + halv
    e_max, n_min = e_min + 2 * halv, n_max - 2 * halv
    H = W = 2 * halv
    hörn = [till_wgs.transform(e, n) for e, n in [(e_min, n_min), (e_max, n_min), (e_max, n_max), (e_min, n_max)]]
    wgs = [min(p[0] for p in hörn), min(p[1] for p in hörn), max(p[0] for p in hörn), max(p[1] for p in hörn)]
    print(f"Område {args.namn}: SWEREF {e_min},{n_min} – {e_max},{n_max}  ({W}×{H} m, utrutnät {k} m)")

    s = lm_session(las_inloggning(args.inloggning))

    # ---- Markhöjd ----
    items = sok(s, DTM, wgs)
    if not items:
        sys.exit("Inga markhöjdsrutor hittades – kontrollera koordinater och behörighet.")
    print(f"Markhöjd: {len(items)} ruta/rutor")
    filer = [ladda_ner(s, cog_href(it), os.path.join(args.cache, "dtm")) for it in items]
    ds = [rasterio.open(f) for f in filer]
    mos, tr = merge(ds, bounds=(e_min, n_min, e_max, n_max), res=(1, 1), nodata=-9999,
                    resampling=Resampling.bilinear)
    for d in ds:
        d.close()
    mark1m = mos[0].astype(np.float32)[:H, :W]
    mark1m[mark1m <= -9998] = np.nan
    if abs(tr.c - e_min) > 0.01 or abs(tr.f - n_max) > 0.01:
        sys.exit(f"Oväntad rutnätsplacering ({tr.c},{tr.f}) – avbryter.")
    mark = blockmedel(mark1m, k)
    skriv_rutnat(os.path.join(args.ut, "hojd"), args.namn, mark, e_min, n_max, k)
    print(f"Markhöjd skriven: {mark.shape[1]}×{mark.shape[0]} celler, "
          f"{np.nanmin(mark):.1f}–{np.nanmax(mark):.1f} m ö.h., {np.isnan(mark).mean() * 100:.1f} % saknas")

    if args.utan_skog:
        print("Klar (utan skog).")
        return

    # ---- Laserdata → vegetationsindex 1 m ----
    import laspy
    items = sok(s, LASER, wgs)
    if not items:
        sys.exit("Inga laserrutor hittades – kontrollera behörighet till Laserdata Nedladdning, skog.")
    print(f"Laserdata: {len(items)} ruta/rutor")
    veg = np.full(H * W, -np.inf, dtype=np.float32)
    tack = np.zeros(H * W, dtype=bool)
    for nr, it in enumerate(items, 1):
        fil = ladda_ner(s, laser_href(it), os.path.join(args.cache, "laser"))
        print(f"  läser ruta {nr}/{len(items)} …", flush=True)
        with laspy.open(fil) as f:
            for chunk in f.chunk_iterator(5_000_000):
                x = np.asarray(chunk.x); y = np.asarray(chunk.y)
                col = np.floor(x - e_min).astype(np.int64)
                row = np.floor(n_max - y).astype(np.int64)
                inne = (col >= 0) & (col < W) & (row >= 0) & (row < H)
                if not inne.any():
                    continue
                idx = row[inne] * W + col[inne]
                tack[idx] = True
                c = np.asarray(chunk.classification)[inne]
                z = np.asarray(chunk.z)[inne].astype(np.float32)
                v = np.isin(c, VEG_KLASSER) & (z > -100)
                np.maximum.at(veg, idx[v], z[v])
        if not args.behall_laser:
            os.remove(fil)
    veg = veg.reshape(H, W)
    veg[~np.isfinite(veg)] = np.nan
    tack = tack.reshape(H, W)
    print(f"Lasertäckning {tack.mean() * 100:.1f} % av området")

    th = tradhojd(veg, tack, mark, k)
    skriv_rutnat(os.path.join(args.ut, "trad"), args.namn, th, e_min, n_max, k)
    skog = th[np.isfinite(th) & (th > 0)]
    print(f"Trädhöjd skriven: skog på {skog.size / max(1, np.isfinite(th).sum()) * 100:.0f} % av ytan"
          + (f", median {np.median(skog):.0f} m" if skog.size else ""))
    print("Klar.")


if __name__ == "__main__":
    main()
