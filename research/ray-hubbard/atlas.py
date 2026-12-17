"""Validate the public register and assemble a local, offline copy with matching layers."""
import argparse
import base64
import hashlib
import json
from pathlib import Path

HERE = Path(__file__).resolve().parent


def require(condition, message):
    if not condition:
        raise ValueError(message)


def read(name):
    return json.loads((HERE / (name + ".json")).read_text(encoding="utf-8"))


def catalog():
    data = {name: read(name) for name in ("places", "sources", "memories", "flights")}
    validate(data)
    return data


def validate(data):
    refs = data["sources"]
    ids = set()
    for record in data["memories"]:
        require(record["source"] in refs, "Missing memoir")
    for label, url in refs.values():
        require(label and url.startswith("https://"), "Invalid record source")
    for place in data["places"]:
        key = place["id"]
        require(key not in ids, f"Duplicate {key}")
        ids.add(key)
        require(len(place["assessment"]) == 4 and all(place["assessment"]), key)
        require(place["limit"] and place["refs"] and set(place["refs"]) <= refs.keys(), key)
        require(len(set(place["compare"])) == 2 and set(place["compare"]) <= set(place["years"]), key)
        x0, y0, x1, y1 = place["box"]
        for point in place["points"]:
            ident = point["id"]
            require(ident not in ids, f"Duplicate {ident}")
            ids.add(ident)
            for x, y in [point["xy"], *point.get("byYear", {}).values()]:
                require(x0 <= x <= x1 and y0 <= y <= y1, f"Outside coverage {ident}")
            lon, lat = point["lonlat"]
            require(-97 < lon < -96 and 32 < lat < 34, f"Coordinate order {ident}")
        for line in place["lines"]:
            xy = line["xy"]
            require(len(xy) == len(line["lonlat"]) and len(xy) >= 2, key)
            require(all(-97 < lon < -96 and 32 < lat < 34 for lon, lat in line["lonlat"]), key)
            if line.get("polygon"):
                area = sum(x*u-y*v for (x,y),(v,u) in zip(xy,xy[1:])) / 2
                require(len(xy) >= 4 and xy[0] == xy[-1] and abs(area) > 1, key)
                require(line["lonlat"][0] == line["lonlat"][-1], key)


def build(folder, out):
    data = catalog()
    manifest = read("checksums")
    keys = {p["id"] + k for p in data["places"] for k in p["years"]} | {"lake", "plat"}
    require(keys == manifest.keys(), "Layer manifest differs from catalog")
    assets = {}
    for key in sorted(keys):
        buf = (folder / (key + ".webp")).read_bytes()
        require(hashlib.sha256(buf).hexdigest() == manifest[key], f"Changed layer {key}")
        assets[key] = "data:image/webp;base64," + base64.b64encode(buf).decode()
    text = (HERE / "index.html").read_text()
    payload = json.dumps(dict(**data, assets=assets), ensure_ascii=False).replace("<", r"\u003c")
    text = text.replace("/*STYLE*/", (HERE / "atlas.css").read_text())
    text = text.replace("/*APP*/", "const atlas=" + payload + ";\n" + (HERE / "viewer.js").read_text())
    out.write_text(text, encoding="utf-8")


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("layers", type=Path)
    cli.add_argument("output", type=Path)
    args = cli.parse_args()
    build(args.layers, args.output)
