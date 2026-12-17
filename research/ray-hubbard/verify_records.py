"""Cross-check the register against original TWDB files, without network access."""
import argparse
import csv
from math import dist
from pathlib import Path
import struct

import numpy as np
from pyproj import Transformer
from shapely.geometry import Polygon

from atlas import catalog, require


def verify(levels, soundings):
    data = catalog()
    with levels.open(encoding="utf-8-sig") as f:
        rows = csv.DictReader(line for line in f if not line.startswith("#"))
        stages = {r["date"]: r["water_level"] for r in rows}
    for flight in data["flights"].values():
        require(float(stages[flight["date"]]) == flight["level"], flight["date"])

    # TWDB PointZ records contain an 8-byte record header, shape type, X, Y, Z and M.
    with soundings.open("rb") as f:
        header = f.read(100)
    require(struct.unpack_from("<i", header, 32)[0] == 11, "Expected PointZ")
    rows = np.memmap(soundings, mode="r", offset=100,
                     dtype=[("prefix", "V8"), ("type", "<i4"), ("xyzm", "<f8", 4)])
    require(len(rows) == 757057 and np.all(rows["type"] == 11), "Unexpected survey layout")
    x, y, z = rows["xyzm"][:, :3].T
    transform = Transformer.from_crs(2276, 4326, always_xy=True)
    n = 0
    worst = 0
    for site in data["places"]:
        coordinates = [(p["xy"], p["lonlat"]) for p in site["points"]]
        for line in site["lines"]:
            coordinates.extend(zip(line["xy"], line["lonlat"]))
            if line.get("polygon"):
                poly = Polygon(line["lonlat"])
                require(poly.is_valid and poly.exterior.is_ccw, line["title"])
        for xy, ll in coordinates:
            worst = max(worst, dist(transform.transform(*xy), ll))
        for p in site["points"]:
            if "reading" not in p:
                continue
            dx, dy = p["xy"]
            d2 = (x - dx)**2 + (y - dy)**2
            nearest = int(d2.argmin())
            require(nearest == p["index"], p["id"])
            require(round(d2[nearest]**0.5) == p["distance"], p["id"])
            require(round(float(435.5 - z[nearest]), 1) == p["reading"], p["id"])
            n += 1
    print("Maximum coordinate discrepancy, degrees", worst)
    require(worst < 0.00001, "Check projected coordinates")
    require(n == 13, "Missing comparisons")
    print("Verified 13 nearest measurements and seven daily levels")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("levels", type=Path)
    parser.add_argument("soundings", type=Path)
    args = parser.parse_args()
    verify(args.levels, args.soundings)
