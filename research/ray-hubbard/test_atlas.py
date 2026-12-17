import datetime
import unittest

from atlas import catalog, read, validate


class RegisterTest(unittest.TestCase):
    def setUp(self):
        self.data = catalog()
        self.places = {v["id"]: v for v in self.data["places"]}

    def test_flights_are_same_tile(self):
        t = self.data["flights"]
        self.assertEqual(len(t), 7)
        for year, row in t.items():
            day = datetime.date.fromisoformat(row["date"])
            self.assertEqual(day.strftime("%y"), year)
            self.assertTrue(row["tile"].endswith("_3296044_" + day.strftime("%Y%m%d")))
        self.assertAlmostEqual(t["22"]["level"] - t["14"]["level"], 7.38)

    def test_building_symbols_have_source_samples(self):
        sites = [p for p in self.places["chaha"]["points"] if p["kind"] == "building"]
        self.assertEqual(len(sites), 11)
        self.assertEqual(sum(p["symbol"] == "open" for p in sites), 3)
        for p in sites:
            self.assertTrue(p["depth"] > 0 and p["distance"] >= 0)
            self.assertTrue(0 <= p["index"] < 757057)

    def test_partial_boundary_and_road_strip(self):
        self.assertFalse(self.places["zion"]["lines"][0].get("polygon"))
        ring = self.places["park"]["lines"][0]["xy"]
        area = abs(sum(x*u-y*v for (x,y),(v,u) in zip(ring,ring[1:]))) / 2
        self.assertAlmostEqual(area * 1.000146135**2 / 43560, 2.745, places=3)

    def test_archive_manifest_and_sources(self):
        keys = {p["id"] + y for p in self.places.values() for y in p["years"]}
        self.assertEqual(keys | {"lake", "plat"}, set(read("checksums")))
        self.data["places"][0]["refs"].append("missing-source")
        with self.assertRaises(ValueError):
            validate(self.data)

    def test_coordinates(self):
        self.data["places"][0]["points"][0]["lonlat"].reverse()
        with self.assertRaises(ValueError):
            validate(self.data)


if __name__ == "__main__":
    unittest.main()
