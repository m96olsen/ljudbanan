#!/usr/bin/env python3
"""
Exporterar markhöjd för ett område till en kompakt rutnätsfil som ljudbanan.se läser
(api/lib/hojd_grid.php). Körs lokalt med ditt Geotorget-konto (du har redan behörighet
till Markhöjdmodell Nedladdning / STAC-hojd).

Skapar två filer:  <namn>.json  (header)  +  <namn>.bin  (int16 LE, radvis uppifrån,
värde*scale = meter, nodata = -32768), i SWEREF 99 TM.

Ladda sedan upp båda till  ~/ljudbanan.se/hojd/  på Simply.

Beroenden:  pip install requests rasterio pyproj numpy
Inloggning: en fil inloggning.txt (rad 1 = användarnamn, rad 2 = lösenord) i samma mapp,
            eller ange --inloggning <sökväg>.

Exempel:
  python export_hojd.py --namn gpssk --lat 57.67150 --lon 11.94350 --halvsida 2500 --steg 2
"""
import argparse, json, os, struct, sys

STAC = "https://api.lantmateriet.se/stac-hojd/v1"
COLLECTION = "dtm-cog"            # markhöjdmodell (DTM), Cloud Optimized GeoTIFF


def las_inloggning(sokvag):
    with open(sokvag, encoding="utf-8") as f:
        rader = [r.strip() for r in f if r.strip()]
    if len(rader) < 2:
        sys.exit("inloggning.txt måste ha användarnamn på rad 1 och lösenord på rad 2")
    return rader[0], rader[1]


def main():
    ap = argparse.ArgumentParser(description="Exportera markhöjd till rutnätsfil för ljudbanan.se")
    ap.add_argument("--namn", required=True, help="filnamn utan ändelse, t.ex. gpssk")
    ap.add_argument("--lat", type=float, help="centrum latitud (WGS84)")
    ap.add_argument("--lon", type=float, help="centrum longitud (WGS84)")
    ap.add_argument("--halvsida", type=float, default=2500, help="halva sidan i meter (2500 = 5x5 km)")
    ap.add_argument("--bbox", nargs=4, type=float, metavar=("E_MIN", "N_MIN", "E_MAX", "N_MAX"),
                    help="SWEREF 99 TM-ruta i stället för centrum")
    ap.add_argument("--steg", type=float, default=2.0, help="upplösning i meter (2 = lagom, 1 = finare/större fil)")
    ap.add_argument("--scale", type=float, default=0.1, help="lagringsskala (0.1 = decimeter)")
    ap.add_argument("--inloggning", default=None, help="sökväg till inloggning.txt")
    ap.add_argument("--cache", default="hojd_cache", help="mapp för nedladdade COG-rutor")
    ap.add_argument("--ut", default=".", help="utmapp för .json/.bin")
    args = ap.parse_args()

    import requests
    import numpy as np
    import rasterio
    from rasterio.merge import merge
    from rasterio.enums import Resampling
    from pyproj import Transformer

    t_4326_3006 = Transformer.from_crs(4326, 3006, always_xy=True)
    t_3006_4326 = Transformer.from_crs(3006, 4326, always_xy=True)

    # Bestäm SWEREF 99 TM-rutan
    if args.bbox:
        e_min, n_min, e_max, n_max = args.bbox
    elif args.lat is not None and args.lon is not None:
        ce, cn = t_4326_3006.transform(args.lon, args.lat)
        e_min, n_min, e_max, n_max = ce - args.halvsida, cn - args.halvsida, ce + args.halvsida, cn + args.halvsida
    else:
        sys.exit("ange antingen --lat och --lon, eller --bbox")

    # STAC-sökning sker i WGS84 – räkna om rutans hörn
    lons, lats = [], []
    for e, n in [(e_min, n_min), (e_max, n_min), (e_max, n_max), (e_min, n_max)]:
        lo, la = t_3006_4326.transform(e, n)
        lons.append(lo); lats.append(la)
    wgs_bbox = [min(lons), min(lats), max(lons), max(lats)]

    inlog = args.inloggning or os.path.join(os.path.dirname(os.path.abspath(__file__)), "inloggning.txt")
    if not os.path.exists(inlog):
        inlog = "inloggning.txt"
    user, pw = las_inloggning(inlog)

    print(f"Område SWEREF 99 TM: {e_min:.0f},{n_min:.0f} – {e_max:.0f},{n_max:.0f}  (steg {args.steg} m)")
    print("Söker rutor i STAC …")
    r = requests.post(f"{STAC}/search", json={"collections": [COLLECTION], "bbox": wgs_bbox, "limit": 100}, timeout=60)
    r.raise_for_status()
    feats = r.json().get("features", [])
    if not feats:
        sys.exit("Inga markhöjdsrutor hittades för området (kontrollera behörighet och koordinater).")

    os.makedirs(args.cache, exist_ok=True)
    lokala = []
    for ft in feats:
        for namn, asset in ft.get("assets", {}).items():
            href = asset.get("href", "")
            if not href.lower().endswith((".tif", ".tiff")):
                continue
            fil = os.path.join(args.cache, os.path.basename(href.split("?")[0]))
            if not os.path.exists(fil):
                print("  laddar ner", os.path.basename(fil))
                with requests.get(href, auth=(user, pw), stream=True, timeout=600) as dl:
                    dl.raise_for_status()
                    with open(fil, "wb") as out:
                        for bit in dl.iter_content(1 << 20):
                            out.write(bit)
            lokala.append(fil)
    if not lokala:
        sys.exit("Rutor hittades men inga GeoTIFF-assets kunde laddas ner.")

    print(f"Slår ihop {len(lokala)} ruta/rutor och samplar till {args.steg} m …")
    datasets = [rasterio.open(f) for f in lokala]
    mosaik, transform = merge(datasets, bounds=(e_min, n_min, e_max, n_max),
                              res=(args.steg, args.steg), resampling=Resampling.bilinear)
    src_nodata = datasets[0].nodata
    for ds in datasets:
        ds.close()

    arr = mosaik[0].astype("float64")   # rad 0 = nordligast (north-up)
    nrows, ncols = arr.shape
    # e_min/n_max = rutnätets väst-/nordkant (transform ger övre vänstra hörnet)
    gx0, gy0 = transform.c, transform.f
    header = {
        "crs": 3006, "e_min": gx0, "n_max": gy0, "res": args.steg,
        "ncols": ncols, "nrows": nrows, "scale": args.scale, "nodata": -32768,
        "bin": f"{args.namn}.bin",
    }

    # Skriv int16 LE, radvis uppifrån
    binpath = os.path.join(args.ut, f"{args.namn}.bin")
    with open(binpath, "wb") as f:
        buf = bytearray()
        for r_ in range(nrows):
            for v in arr[r_]:
                if (src_nodata is not None and v == src_nodata) or not np.isfinite(v):
                    iv = -32768
                else:
                    iv = int(round(v / args.scale))
                    iv = max(-32767, min(32767, iv))
                buf += struct.pack("<h", iv)
        f.write(buf)
    with open(os.path.join(args.ut, f"{args.namn}.json"), "w", encoding="utf-8") as f:
        json.dump(header, f, ensure_ascii=False)

    mb = len(buf) / (1 << 20)
    print(f"Klart: {args.namn}.json + {args.namn}.bin  ({ncols}×{nrows} celler, {mb:.1f} MB)")
    print(f"Ladda upp båda till  ~/ljudbanan.se/hojd/  på Simply.")
    print("Verifiera sedan:  https://ljudbanan.se/api/hojd.php?test=1   (grid_omraden ska bli true)")


if __name__ == "__main__":
    main()
