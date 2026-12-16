#!/usr/bin/env python3
"""Georeference unrectified historical SMU aerial photographs of Downtown Dallas:
1. October 1930 Fairchild Aerial Survey (`data/raw/smu_1930/dmp052b_downtown_unlabeled.jpg`)
2. October 1930 Fairchild north-downtown frame (`data/raw/smu_1930/dmp051b_north_downtown_unlabeled.jpg`)
3. 1945 USAAF / USDA Aerial Survey (`data/raw/smu_1945/agr_002_downtown_1945_unlabeled.jpg`)

Fits an affine transformation in EPSG:3857 (audited in EPSG:32614 UTM Zone 14N
meters!) against verified OpenStreetMap downtown street intersections, computes
both control-point RMS error, leave-one-out cross-validation RMS error, AND
held-out independent checkpoint RMS error in meters, warps into axis-aligned
Web Mercator (EPSG:3857) RGBA WebP overlays cropped cleanly to the Downtown
Dallas study area, and writes full GCP + residual audit records to
`data/control-points/`.

Scientific integrity note:
- These historical photographs are unrectified single-frame aerial photographs
  (NOT DEM-orthorectified orthophotos). Street-level ground control is audited
  per sheet in EPSG:32614. Elevated skyscraper rooftops exhibit radial
  perspective relief displacement (~5–15 m). The north 1930 frame is controlled
  from the downtown overlap north to McKinney & Hall; past that the same affine
  is extended a short distance to the frame edge.
"""

from __future__ import annotations

import json
import math
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import numpy as np
from PIL import Image
from pyproj import Transformer
from rasterio.enums import Resampling
from rasterio.transform import Affine, from_bounds
from rasterio.warp import reproject
from shapely.geometry import MultiPoint, Polygon

ROOT = Path(__file__).resolve().parents[2]
OSM_INTERSECTIONS_PATH = ROOT / "data" / "raw" / "osm" / "dallas_intersections.json"
OUT_MAPS = ROOT / "public" / "imagery" / "maps"
OUT_GCP = ROOT / "data" / "control-points"

OUT_MAPS.mkdir(parents=True, exist_ok=True)
OUT_GCP.mkdir(parents=True, exist_ok=True)

T_4326_TO_3857 = Transformer.from_crs("EPSG:4326", "EPSG:3857", always_xy=True)
T_3857_TO_4326 = Transformer.from_crs("EPSG:3857", "EPSG:4326", always_xy=True)
T_4326_TO_UTM14 = Transformer.from_crs("EPSG:4326", "EPSG:32614", always_xy=True)

# Verified pixel coordinates on dmp052b_downtown_unlabeled.jpg (2800x2277)
# Tuple: (OSM intersection key, pixel_x, pixel_y, is_independent_checkpoint)
GCPS_1930_FAIRCHILD: list[tuple[str, float, float, bool]] = [
    ("Elm Street & North Houston Street", 552.0, 566.0, False),
    ("Main Street & South Houston Street", 569.0, 642.0, True),
    ("Commerce Street & South Houston Street", 586.0, 716.0, False),
    ("South Houston Street & Young Street", 640.0, 922.0, False),
    ("Elm Street & North Market Street", 720.0, 530.0, True),
    ("Main Street & South Market Street", 737.0, 606.0, False),
    ("Commerce Street & South Market Street", 754.0, 681.0, False),
    ("Elm Street & North Lamar Street", 884.0, 492.0, False),
    ("Main Street & South Lamar Street", 902.0, 570.0, True),
    ("South Lamar Street & Young Street", 980.0, 845.0, False),
    ("Elm Street & North Akard Street", 1345.0, 392.0, False),
    ("Main Street & North Akard Street", 1364.0, 466.0, True),
    ("Commerce Street & South Akard Street", 1382.0, 539.0, False),
    ("Elm Street & North Ervay Street", 1577.0, 339.0, False),
    ("Main Street & North Ervay Street", 1595.0, 413.0, True),
    ("Commerce Street & South Ervay Street", 1612.0, 487.0, False),
    ("Elm Street & North Harwood Street", 1855.0, 275.0, False),
    ("Main Street & North Harwood Street", 1874.0, 350.0, True),
    ("Commerce Street & South Harwood Street", 1888.0, 425.0, False),
    ("Elm Street & North Pearl Expressway", 2032.0, 236.0, False),
    ("Commerce Street & South Pearl Expressway", 2050.0, 388.0, False),
]

# Intersections north of data/raw/osm/dallas_intersections.json. These four are
# shared OSM API 0.6 way nodes, confirmed against the map on 2026-12-16.
# Catalog keys win when both files name the same crossing.
# Cedar Springs & Routh is omitted: the ways meet as a short jog at two nodes
# about 9 m apart, not at one node.
OSM_NORTH_SUPPLEMENT: dict[str, dict[str, float]] = {
    "Fairmount Street & Thomas Avenue": {"lon": -96.8004391, "lat": 32.7938475},
    "McKinney Avenue & North Hall Street": {"lon": -96.7994071, "lat": 32.8042658},
    "North Hall Street & State Street": {"lon": -96.7946157, "lat": 32.8001316},
    "Ross Avenue & Routh Street": {"lon": -96.7948612, "lat": 32.7906001},
}

# Pavement-centerline reads on dmp051b_north_downtown_unlabeled.jpg (2800x2189).
# Tuple: (intersection key, pixel_x, pixel_y, is_independent_checkpoint)
GCPS_1930_FAIRCHILD_NORTH: list[tuple[str, float, float, bool]] = [
    ("Continental Avenue & North Houston Street", 474.5, 2161.4, False),
    ("North Houston Street & North Lamar Street", 484.3, 2078.0, False),
    ("Broom Street & North Lamar Street", 554.9, 2137.9, False),
    ("McKinney Avenue & North Griffin Street", 718.8, 2113.2, True),
    ("McKinney Avenue & North Field Street", 862.9, 1965.7, False),
    ("Cedar Springs Road & North Akard Street", 876.1, 1689.3, False),
    ("McKinney Avenue & North Akard Street", 947.8, 1752.8, False),
    ("Freeman Street & Ross Avenue", 1188.6, 2092.9, False),
    ("North Akard Street & Ross Avenue", 1236.0, 2046.6, False),
    ("North Akard Street & San Jacinto Street", 1258.1, 2125.3, False),
    ("North Ervay Street & San Jacinto Street", 1292.7, 2094.8, True),
    ("Fairmount Street & Thomas Avenue", 1337.3, 1264.1, False),
    ("Flora Street & North Pearl Street", 1467.8, 1727.3, False),
    ("McKinney Avenue & North Hall Street", 1492.5, 284.8, False),
    ("Federal Street & North Saint Paul Street", 1499.9, 2152.1, False),
    ("Federal Street & North Harwood Street", 1608.5, 2083.1, False),
    ("Bryan Street & North Harwood Street", 1652.6, 2119.8, False),
    ("Bryan Street & North Pearl Street", 1803.5, 1999.3, False),
    ("Live Oak Street & North Olive Street", 1847.9, 2155.3, False),
    ("Ross Avenue & Routh Street", 1850.3, 1564.2, False),
    ("North Hall Street & State Street", 1925.9, 662.2, True),
]


# Verified pixel coordinates on agr_002_downtown_1945_unlabeled.jpg (2799x2660)
# Excludes Young & Akard (which shifted ~14m during 1970s City Hall Plaza reconstruction).
GCPS_1945_USDA: list[tuple[str, float, float, bool]] = [
    ("Elm Street & North Houston Street", 902.0, 114.0, False),
    ("Main Street & South Houston Street", 908.0, 137.0, True),
    ("Commerce Street & South Houston Street", 914.0, 160.0, False),
    ("South Houston Street & Young Street", 932.0, 224.0, False),
    ("Elm Street & North Lamar Street", 1003.0, 91.0, False),
    ("South Lamar Street & Young Street", 1034.0, 200.0, False),
    ("Elm Street & North Akard Street", 1144.0, 60.0, False),
    ("Commerce Street & South Akard Street", 1156.0, 106.0, True),
    ("Commerce Street & South Ervay Street", 1227.0, 90.0, False),
    ("South Ervay Street & Young Street", 1248.0, 158.0, True),
    ("Commerce Street & South Harwood Street", 1311.0, 70.0, False),
    ("Commerce Street & South Pearl Expressway", 1360.0, 58.0, False),
]


def bounds_3857_to_corners_and_bbox(
    left: float, bottom: float, right: float, top: float
) -> tuple[list[float], list[list[float]]]:
    tl = list(T_3857_TO_4326.transform(left, top))
    tr = list(T_3857_TO_4326.transform(right, top))
    br = list(T_3857_TO_4326.transform(right, bottom))
    bl = list(T_3857_TO_4326.transform(left, bottom))
    corners = [[round(c[0], 7), round(c[1], 7)] for c in (tl, tr, br, bl)]
    bbox = [
        round(min(c[0] for c in corners), 7),
        round(min(c[1] for c in corners), 7),
        round(max(c[0] for c in corners), 7),
        round(max(c[1] for c in corners), 7),
    ]
    return bbox, corners


def extract_coverage_polygon_4326(
    valid_mask: np.ndarray,
    transform_3857: Affine,
) -> tuple[dict[str, Any], float]:
    step = max(1, min(valid_mask.shape) // 256)
    sub = valid_mask[::step, ::step]
    sh, sw = sub.shape
    pts_px = []
    for r in range(sh):
        row_xs = np.nonzero(sub[r])[0]
        if len(row_xs):
            pts_px.append((int(row_xs[0]) * step, r * step))
            pts_px.append((int(row_xs[-1]) * step, r * step))
    for c in range(sw):
        col_ys = np.nonzero(sub[:, c])[0]
        if len(col_ys):
            pts_px.append((c * step, int(col_ys[0]) * step))
            pts_px.append((c * step, int(col_ys[-1]) * step))

    pts_3857 = [transform_3857 * (px + 0.5, py + 0.5) for px, py in pts_px]
    hull_3857 = MultiPoint(pts_3857).convex_hull.simplify(4.0, preserve_topology=True)
    if not isinstance(hull_3857, Polygon):
        hull_3857 = MultiPoint(pts_3857).envelope

    ring_4326 = []
    ring_utm = []
    for mx, my in hull_3857.exterior.coords:
        lon, lat = T_3857_TO_4326.transform(mx, my)
        ring_4326.append([round(float(lon), 7), round(float(lat), 7)])
        ux, uy = T_4326_TO_UTM14.transform(lon, lat)
        ring_utm.append((ux, uy))
    if ring_4326[0] != ring_4326[-1]:
        ring_4326.append(ring_4326[0])
    return {"type": "Polygon", "coordinates": [ring_4326]}, round(float(Polygon(ring_utm).area), 1)


def georeference_aerial(
    sheet_id: str,
    src_path: Path,
    gcps: list[tuple[str, float, float, bool]],
    crop_bbox_4326: tuple[float, float, float, float],
    intersections: dict[str, dict[str, Any]],
    mask_top_px: int = 0,
    mask_border_px: int = 12,
    max_width: int = 2048,
    notes: str = "",
) -> dict[str, Any]:
    im = Image.open(src_path).convert("RGB")
    arr = np.array(im)  # H, W, 3
    sh, sw = arr.shape[:2]

    # Build source alpha mask excluding white/black scan borders
    src_valid = np.ones((sh, sw), dtype=bool)
    if mask_top_px > 0:
        src_valid[:mask_top_px, :] = False
    if mask_border_px > 0:
        src_valid[:mask_border_px, :] = False
        src_valid[-mask_border_px:, :] = False
        src_valid[:, :mask_border_px] = False
        src_valid[:, -mask_border_px:] = False

    train = [g for g in gcps if not g[3]]
    checks = [g for g in gcps if g[3]]

    def to_mats(items):
        px = np.array([[g[1], g[2], 1.0] for g in items], dtype=np.float64)
        m3857 = np.array(
            [T_4326_TO_3857.transform(intersections[g[0]]["lon"], intersections[g[0]]["lat"]) for g in items],
            dtype=np.float64,
        )
        utm14 = np.array(
            [T_4326_TO_UTM14.transform(intersections[g[0]]["lon"], intersections[g[0]]["lat"]) for g in items],
            dtype=np.float64,
        )
        return px, m3857, utm14

    tr_px, _, tr_utm = to_mats(train)
    ch_px, _, ch_utm = to_mats(checks)
    all_px, all_3857, all_utm = to_mats(gcps)

    # Train/check split metrics in UTM Zone 14N meters
    coef_tr_utm, _, _, _ = np.linalg.lstsq(tr_px, tr_utm, rcond=None)
    tr_errs = np.linalg.norm(tr_px @ coef_tr_utm - tr_utm, axis=1)
    ch_errs = np.linalg.norm(ch_px @ coef_tr_utm - ch_utm, axis=1)
    train_rms_m = float(np.sqrt(np.mean(tr_errs ** 2)))
    check_rms_m = float(np.sqrt(np.mean(ch_errs ** 2)))

    # Leave-one-out cross-validation across all GCPs in UTM 14N meters
    loo_errs = []
    for i in range(len(gcps)):
        m = np.arange(len(gcps)) != i
        ci, _, _, _ = np.linalg.lstsq(all_px[m], all_utm[m], rcond=None)
        loo_errs.append(float(np.linalg.norm(all_px[i] @ ci - all_utm[i])))
    loo_rms_m = float(np.sqrt(np.mean(np.array(loo_errs) ** 2)))

    # Final affine warp fit on all verified GCPs
    coef_all_3857, _, _, _ = np.linalg.lstsq(all_px, all_3857, rcond=None)
    coef_all_utm, _, _, _ = np.linalg.lstsq(all_px, all_utm, rcond=None)
    all_errs = np.linalg.norm(all_px @ coef_all_utm - all_utm, axis=1)
    all_rms_m = float(np.sqrt(np.mean(all_errs ** 2)))
    max_res_m = float(np.max(all_errs))

    src_affine_3857 = Affine(
        coef_all_3857[0, 0],
        coef_all_3857[1, 0],
        coef_all_3857[2, 0],
        coef_all_3857[0, 1],
        coef_all_3857[1, 1],
        coef_all_3857[2, 1],
    )

    min_lon, min_lat, max_lon, max_lat = crop_bbox_4326
    left, bottom = T_4326_TO_3857.transform(min_lon, min_lat)
    right, top = T_4326_TO_3857.transform(max_lon, max_lat)

    span_x = right - left
    span_y = top - bottom
    out_w = max_width
    out_h = max(1, int(round(out_w * span_y / span_x)))
    dst_transform = from_bounds(left, bottom, right, top, out_w, out_h)

    src_rgba = np.zeros((4, sh, sw), dtype=np.uint8)
    src_rgba[:3] = np.transpose(arr, (2, 0, 1))
    src_rgba[3] = np.where(src_valid, 255, 0).astype(np.uint8)

    warped = np.zeros((4, out_h, out_w), dtype=np.uint8)
    for b in range(4):
        reproject(
            source=src_rgba[b],
            destination=warped[b],
            src_transform=src_affine_3857,
            src_crs="EPSG:3857",
            dst_transform=dst_transform,
            dst_crs="EPSG:3857",
            resampling=Resampling.cubic if b < 3 else Resampling.nearest,
        )

    rgba = np.transpose(warped, (1, 2, 0))
    valid_out = rgba[:, :, 3] > 128
    rgba[:, :, 3] = np.where(valid_out, 255, 0).astype(np.uint8)

    # Trim empty transparent rows/cols
    ys, xs = np.nonzero(valid_out)
    y0, y1 = int(ys.min()), int(ys.max()) + 1
    x0, x1 = int(xs.min()), int(xs.max()) + 1
    rgba = rgba[y0:y1, x0:x1]
    valid_out = valid_out[y0:y1, x0:x1]
    new_left, new_top = dst_transform * (x0, y0)
    new_right, new_bottom = dst_transform * (x1, y1)
    out_h, out_w = rgba.shape[:2]
    dst_transform = from_bounds(new_left, new_bottom, new_right, new_top, out_w, out_h)

    out_path = OUT_MAPS / f"{sheet_id}.webp"
    Image.fromarray(rgba, mode="RGBA").save(out_path, format="WEBP", quality=86, method=4)

    bbox, corners = bounds_3857_to_corners_and_bbox(new_left, new_bottom, new_right, new_top)
    cov_poly, cov_area_m2 = extract_coverage_polygon_4326(valid_out, dst_transform)

    # Export GCP coordinates in BOTH original source pixel space and final warped WebP pixel space
    inv_dst = ~dst_transform
    gcp_records = []
    gcp_audit_detail = []
    for idx, ((lbl, sx, sy, is_chk), err_m, loo_m) in enumerate(zip(gcps, all_errs, loo_errs)):
        pt = intersections[lbl]
        mx, my = T_4326_TO_3857.transform(pt["lon"], pt["lat"])
        px, py = inv_dst * (mx, my)
        px_clamped = round(float(max(0.0, min(out_w - 1, px))), 2)
        py_clamped = round(float(max(0.0, min(out_h - 1, py))), 2)
        gcp_records.append(
            {
                "id": f"gcp-{sheet_id}-{idx + 1:02d}",
                "pixelX": px_clamped,
                "pixelY": py_clamped,
                "lon": round(float(pt["lon"]), 7),
                "lat": round(float(pt["lat"]), 7),
                "label": f"{lbl} ({'checkpoint' if is_chk else 'control'})",
                "residualMeters": round(float(err_m), 2),
            }
        )
        gcp_audit_detail.append(
            {
                "id": f"gcp-{sheet_id}-{idx + 1:02d}",
                "intersection": lbl,
                "role": "independent_checkpoint" if is_chk else "control_point",
                "rawPixelX": sx,
                "rawPixelY": sy,
                "warpedPixelX": px_clamped,
                "warpedPixelY": py_clamped,
                "lon": round(float(pt["lon"]), 7),
                "lat": round(float(pt["lat"]), 7),
                "fitResidualMeters": round(float(err_m), 2),
                "looResidualMeters": round(float(loo_m), 2),
            }
        )

    audit_payload = {
        "sheet_id": sheet_id,
        "generated_at": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "source_image": str(src_path.relative_to(ROOT)),
        "output_webp": f"/imagery/maps/{sheet_id}.webp",
        "local_file": str(out_path.relative_to(ROOT)),
        "bytes": out_path.stat().st_size,
        "raw_width_px": sw,
        "raw_height_px": sh,
        "width_px": out_w,
        "height_px": out_h,
        "crs": "EPSG:3857",
        "audit_crs": "EPSG:32614",
        "method": "affine",
        "is_orthorectified": False,
        "bounds_3857": [new_left, new_bottom, new_right, new_top],
        "transform_3857": list(dst_transform)[:6],
        "bounds": bbox,
        "cornerCoordinates": corners,
        "coveragePolygon": cov_poly,
        "coverageAreaM2": cov_area_m2,
        "metrics_utm14_meters": {
            "controlPointCount": len(train),
            "independentCheckpointCount": len(checks),
            "combinedRmsMeters": round(all_rms_m, 2),
            "trainRmsMeters": round(train_rms_m, 2),
            "independentCheckpointRmsMeters": round(check_rms_m, 2),
            "leaveOneOutRmsMeters": round(loo_rms_m, 2),
            "maxResidualMeters": round(max_res_m, 2),
        },
        "georef_audit": {
            "method": "affine",
            "version": f"ghost-earth-aerial-affine-v1-2026",
            "auditCrs": "EPSG:32614",
            "controlPoints": gcp_records,
            "rmsErrorMeters": round(all_rms_m, 2),
            "maxResidualMeters": round(max_res_m, 2),
            "estimatedUncertaintyMeters": round(max(loo_rms_m, check_rms_m), 2),
            "notes": (
                f"{notes} Affine warp of unrectified historical aerial photograph (NOT DEM-orthorectified; "
                f"skyscraper rooflines exhibit ~5–15 m radial perspective displacement). Audited in EPSG:32614 "
                f"(UTM 14N): {len(train)} control points (RMS {train_rms_m:.2f} m), {len(checks)} independent "
                f"checkpoints (RMS {check_rms_m:.2f} m), LOO CV RMS {loo_rms_m:.2f} m, combined RMS {all_rms_m:.2f} m."
            ),
        },
        "gcp_audit_detail": gcp_audit_detail,
    }

    (OUT_GCP / f"{sheet_id}_gcps.json").write_text(json.dumps(audit_payload, indent=2))
    return audit_payload


def load_intersections() -> dict[str, Any]:
    intersections = json.loads(OSM_INTERSECTIONS_PATH.read_text())
    for key, value in OSM_NORTH_SUPPLEMENT.items():
        intersections.setdefault(key, value)
    return intersections


NORTH_1930_NOTES = (
    "October 1930 Fairchild Aerial Surveys photograph of north downtown Dallas "
    "(SMU Central University Libraries dmp051b). Pavement centerlines were read on the unlabeled frame. "
    "Ground coordinates are data/raw/osm/dallas_intersections.json, plus four OSM API 0.6 nodes "
    "north of that extract (Fairmount & Thomas, McKinney & Hall, Hall & State, Ross & Routh), "
    "confirmed against the OSM map on 2026-12-16. Cedar Springs & Routh was not used: those ways "
    "meet as a short jog at two nodes about 9 m apart. "
    "The frame edge north of McKinney & Hall is this same affine extended a short distance."
)


def georeference_fairchild_north(intersections: dict[str, Any]) -> dict[str, Any]:
    return georeference_aerial(
        sheet_id="dallas_1930_fairchild_north",
        src_path=ROOT / "data" / "raw" / "smu_1930" / "dmp051b_north_downtown_unlabeled.jpg",
        gcps=GCPS_1930_FAIRCHILD_NORTH,
        crop_bbox_4326=(-96.8165, 32.7828, -96.7835, 32.8085),
        intersections=intersections,
        mask_top_px=0,
        mask_border_px=12,
        max_width=2048,
        notes=NORTH_1930_NOTES,
    )


def main() -> None:
    intersections = load_intersections()

    print("Georeferencing SMU 1930 Fairchild Aerial -> dallas_1930_fairchild.webp...", flush=True)
    res_1930 = georeference_aerial(
        sheet_id="dallas_1930_fairchild",
        src_path=ROOT / "data" / "raw" / "smu_1930" / "dmp052b_downtown_unlabeled.jpg",
        gcps=GCPS_1930_FAIRCHILD,
        crop_bbox_4326=(-96.8145, 32.7720, -96.7875, 32.7875),
        intersections=intersections,
        mask_top_px=10,
        mask_border_px=12,
        max_width=2048,
        notes="October 1930 Fairchild Aerial Surveys photograph of Downtown Dallas (SMU Central University Libraries dmp052b).",
    )
    m30 = res_1930["metrics_utm14_meters"]
    print(
        f"  [OK] dallas_1930_fairchild {res_1930['width_px']}x{res_1930['height_px']} "
        f"({res_1930['bytes']/1024:.1f} KB) RMS={m30['combinedRmsMeters']}m "
        f"(chk={m30['independentCheckpointRmsMeters']}m, LOO={m30['leaveOneOutRmsMeters']}m)",
        flush=True,
    )

    print("Georeferencing SMU 1930 Fairchild north frame -> dallas_1930_fairchild_north.webp...", flush=True)
    res_1930n = georeference_fairchild_north(intersections)
    m30n = res_1930n["metrics_utm14_meters"]
    print(
        f"  [OK] dallas_1930_fairchild_north {res_1930n['width_px']}x{res_1930n['height_px']} "
        f"({res_1930n['bytes']/1024:.1f} KB) RMS={m30n['combinedRmsMeters']}m "
        f"(chk={m30n['independentCheckpointRmsMeters']}m, LOO={m30n['leaveOneOutRmsMeters']}m) "
        f"bounds={res_1930n['bounds']}",
        flush=True,
    )

    print("Georeferencing SMU 1945 USDA Aerial -> dallas_1945_usda.webp...", flush=True)
    res_1945 = georeference_aerial(
        sheet_id="dallas_1945_usda",
        src_path=ROOT / "data" / "raw" / "smu_1945" / "agr_002_downtown_1945_unlabeled.jpg",
        gcps=GCPS_1945_USDA,
        crop_bbox_4326=(-96.8155, 32.7705, -96.7865, 32.7855),
        intersections=intersections,
        mask_top_px=48,
        mask_border_px=12,
        max_width=2048,
        notes="1945 USAAF/USDA aerial survey photograph of Downtown Dallas & Trinity Floodway (SMU Foscue Map Collection agr/2).",
    )
    m45 = res_1945["metrics_utm14_meters"]
    print(
        f"  [OK] dallas_1945_usda {res_1945['width_px']}x{res_1945['height_px']} "
        f"({res_1945['bytes']/1024:.1f} KB) RMS={m45['combinedRmsMeters']}m "
        f"(chk={m45['independentCheckpointRmsMeters']}m, LOO={m45['leaveOneOutRmsMeters']}m)",
        flush=True,
    )

    out_manifest = OUT_GCP / "processed_aerials_manifest.json"
    out_manifest.write_text(
        json.dumps(
            {
                "generated_at": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
                "aerials": {
                    "dallas_1930_fairchild": res_1930,
                    "dallas_1930_fairchild_north": res_1930n,
                    "dallas_1945_usda": res_1945,
                },
            },
            indent=2,
        )
    )
    print(f"\nAerials manifest saved -> {out_manifest}")


def run_north_only() -> None:
    """Georeference the north frame and add its manifest key without rewriting the other aerials."""
    intersections = load_intersections()
    print("Georeferencing SMU 1930 Fairchild north frame -> dallas_1930_fairchild_north.webp...", flush=True)
    res = georeference_fairchild_north(intersections)
    metrics = res["metrics_utm14_meters"]
    print(
        f"  [OK] dallas_1930_fairchild_north {res['width_px']}x{res['height_px']} "
        f"({res['bytes']/1024:.1f} KB) RMS={metrics['combinedRmsMeters']}m "
        f"(chk={metrics['independentCheckpointRmsMeters']}m, LOO={metrics['leaveOneOutRmsMeters']}m) "
        f"bounds={res['bounds']}",
        flush=True,
    )
    manifest_path = OUT_GCP / "processed_aerials_manifest.json"
    manifest = json.loads(manifest_path.read_text())
    manifest.setdefault("aerials", {})
    manifest["aerials"]["dallas_1930_fairchild_north"] = res
    manifest["generated_at"] = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    manifest_path.write_text(json.dumps(manifest, indent=2) + "\n")
    print(f"Added dallas_1930_fairchild_north to {manifest_path}")


if __name__ == "__main__":
    import sys

    if len(sys.argv) > 1 and sys.argv[1] == "north":
        run_north_only()
    else:
        main()
