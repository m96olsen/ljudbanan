"""
Ren beräkning för områdesexporten (bara numpy) – testbar utan laspy/rasterio.

Trädhöjd enligt samma princip som Buller3:
  * vegetationsindex = högsta vegetationspunkt per 1x1 m-cell (m ö.h.)
  * trädtopp = 90:e percentilen av cellernas maxhöjd i ett 6x6 m-fönster,
    bara där minst 30 % av fönstret har vegetation (skiljer skog från ledningar,
    stolpar och enstaka träd)
  * trädhöjd = trädtopp - markhöjd; under 2 m räknas som ingen skog

Rutnätsformat (läses av public/api/lib/hojd_grid.php):
  <namn>.json  header {crs, e_min, n_max, res, ncols, nrows, scale, nodata, bin}
  <namn>.bin   int16 little endian, rad 0 = nordligast, värde*scale = meter,
               nodata = -32768
"""
import json
import os
import warnings

import numpy as np
from numpy.lib.stride_tricks import sliding_window_view

FONSTER = 6           # m, fönstrets sida
MIN_ANDEL = 0.30      # minsta andel celler med vegetation i fönstret
PERCENTIL = 90
MIN_TRADHOJD = 2.0    # m
NODATA = -32768


def blockmedel(a, k):
    """Medel över k×k-block, nan ignoreras (nan där hela blocket saknas). Formen måste vara delbar med k."""
    if k == 1:
        return a.astype(np.float32, copy=True)
    H, W = a.shape
    b = a[: H // k * k, : W // k * k].reshape(H // k, k, W // k, k)
    with warnings.catch_warnings():
        warnings.simplefilter("ignore", RuntimeWarning)
        return np.nanmean(b, axis=(1, 3)).astype(np.float32)


def blocknagon(a, k):
    """True där någon cell i k×k-blocket är True."""
    if k == 1:
        return a.copy()
    H, W = a.shape
    return a[: H // k * k, : W // k * k].reshape(H // k, k, W // k, k).any(axis=(1, 3))


def tradhojd(veg1m, tackning1m, mark_steg, steg, rad_per_varv=64):
    """
    veg1m       högsta vegetationspunkt per 1 m-cell (m ö.h.), nan där inga vegetationspunkter
    tackning1m  True där laserdata finns (oavsett klass)
    mark_steg   markhöjd per utcell (steg m)
    steg        utcellens storlek i meter (heltal)
    Returnerar trädhöjd över mark per utcell (m): 0 = ingen skog, nan = laserdata saknas.
    """
    k = int(steg)
    if k < 1 or k != steg:
        raise ValueError("steg måste vara ett heltal ≥ 1")
    w = FONSTER
    H, W = veg1m.shape
    ut_h, ut_w = H // k, W // k
    pad = max(0, (w - k) // 2)
    v = np.pad(veg1m.astype(np.float32), ((pad, w), (pad, w)), constant_values=np.nan)
    topp = np.full((ut_h, ut_w), np.nan, dtype=np.float32)

    for r0 in range(0, ut_h, rad_per_varv):
        r1 = min(ut_h, r0 + rad_per_varv)
        del_v = v[r0 * k : (r1 - 1) * k + w, :]
        fon = sliding_window_view(del_v, (w, w))[::k, ::k][: r1 - r0, :ut_w]
        fon = fon.reshape(r1 - r0, ut_w, w * w)
        fylld = np.count_nonzero(~np.isnan(fon), axis=2) / (w * w)
        with warnings.catch_warnings():
            warnings.simplefilter("ignore", RuntimeWarning)
            p = np.nanpercentile(fon, PERCENTIL, axis=2)
        p[fylld < MIN_ANDEL] = np.nan
        topp[r0:r1] = p

    hojd = topp - mark_steg[:ut_h, :ut_w]
    ut = np.where(np.isnan(hojd) | (hojd < MIN_TRADHOJD), 0.0, hojd).astype(np.float32)
    ut[~blocknagon(tackning1m, k)[:ut_h, :ut_w]] = np.nan     # ingen laser alls
    ut[np.isnan(mark_steg[:ut_h, :ut_w])] = np.nan            # ingen markhöjd
    return ut


def skriv_rutnat(mapp, namn, arr, e_min, n_max, res, scale=0.1):
    """Skriver <namn>.json + <namn>.bin. arr är north-up (rad 0 = nordligast), nan = nodata."""
    os.makedirs(mapp, exist_ok=True)
    a = np.asarray(arr, dtype=np.float64)
    iv = np.where(np.isfinite(a), np.round(a / scale), NODATA)
    iv = np.clip(iv, -32767, 32767)
    iv[~np.isfinite(a)] = NODATA
    iv.astype("<i2").tofile(os.path.join(mapp, f"{namn}.bin"))
    nrows, ncols = a.shape
    header = {"crs": 3006, "e_min": float(e_min), "n_max": float(n_max), "res": float(res),
              "ncols": int(ncols), "nrows": int(nrows), "scale": scale, "nodata": NODATA,
              "bin": f"{namn}.bin"}
    with open(os.path.join(mapp, f"{namn}.json"), "w", encoding="utf-8") as f:
        json.dump(header, f)
    return header
