"""Old-shape compatibility: files saved by an older release still load, and every later schema change is checked against them.

The fixtures in tests/fixtures/compat/v0.8.3 are a settings file, a layout export and a theme export as v0.8.3 wrote them.
Every schema or format change should keep these working: add a step to CONFIG_UPGRADES (and bump CONFIG_SCHEMA) and this
check tells you if the upgrade drops something. The browser half of the check (layout and theme import) is
tests/compat-fixtures-check.js.

Run with: python3 -m unittest tests/test_compat_fixtures.py  (or: python3 -m unittest discover -s tests)
"""

import importlib.util
import json
import os
from pathlib import Path
import re
import sys
from tempfile import TemporaryDirectory
import unittest

ROOT = Path(__file__).resolve().parent.parent
FIXTURES = ROOT / "tests" / "fixtures" / "compat" / "v0.8.3"
TMP = TemporaryDirectory()
os.environ["COUNTERTOP_DATA"] = TMP.name
spec = importlib.util.spec_from_file_location("countertop", ROOT / "tools" / "countertop.py")
ct = importlib.util.module_from_spec(spec)
sys.argv = ["countertop.py"]
spec.loader.exec_module(ct)


def fixture(name):
    return (FIXTURES / name).read_text(encoding="utf-8")


def load_settings_fixture():
    """Put the v0.8.3 settings file in place as the only file in the data folder, and load it the way the server does."""
    for f in Path(TMP.name).rglob("*"):
        if f.is_file():
            f.unlink()
    ct.CONFIG_PROBLEM.clear()
    ct.CONFIG_FILE.write_text(fixture("dashboard.json"), encoding="utf-8")
    return ct.config_load()


def format_limit():
    """The newest layout/theme/effect format this build reads (LIB_FMT in tools/control/library.js)."""
    src = (ROOT / "tools" / "control" / "library.js").read_text(encoding="utf-8")
    m = re.search(r"const LIB_FMT = (\d+);", src)
    return int(m.group(1)) if m else None


class SettingsFixture(unittest.TestCase):
    def test_v083_settings_load_and_come_out_at_the_current_schema(self):
        self.assertEqual(json.loads(fixture("dashboard.json"))["schema"], 5)   # v0.8.3 wrote schema 5
        load_settings_fixture()
        stored = json.loads(ct.CONFIG_FILE.read_text(encoding="utf-8"))
        self.assertEqual(stored.get("schema"), ct.CONFIG_SCHEMA)     # any later upgrade ends at the current schema

    def test_v083_pages_and_tiles_survive(self):
        mods = load_settings_fixture()["modules"]
        pages = {p["id"]: p for p in mods["pages"]["settings"]["items"]}
        self.assertEqual(list(pages), ["main", "night"])
        self.assertEqual([s["id"] for s in pages["main"]["slots"]], ["m_clock", "m_weather", "m_week", "m_stage", "m_list"])
        self.assertEqual(pages["main"]["slots"][3]["more"], ["hours"])
        self.assertEqual(pages["main"]["slots"][3]["every"], 75)
        tiles = {t["id"]: t for t in mods["tiles"]["settings"]["items"]}
        self.assertEqual(tiles["list"]["settings"]["list"], "lst_groceries")
        self.assertEqual(tiles["list"]["name"], "Groceries")

    def test_every_box_points_at_a_tile_that_exists(self):
        # a page slot naming a missing tile would show an empty box after an upgrade; catch it here
        mods = load_settings_fixture()["modules"]
        ids = {t["id"] for t in mods["tiles"]["settings"]["items"]}
        for page in mods["pages"]["settings"]["items"]:
            for sl in page["slots"]:
                for m in [sl["mod"]] + list(sl.get("more") or []):
                    self.assertIn(m, ids, "%s on page %s names no tile" % (m, page["id"]))

    def test_v083_settings_keep_look_deals_and_night(self):
        mods = load_settings_fixture()["modules"]
        self.assertEqual(mods["deals"]["settings"]["zip"], "63101")
        self.assertEqual(mods["deals"]["settings"]["always"], ["coffee"])
        self.assertEqual(mods["night"]["settings"]["start"], 22)
        self.assertEqual(mods["look"]["settings"]["rules"][0]["look"], "calm-evening")
        self.assertEqual(mods["look"]["settings"]["accent"], "#7cb7ff")

    def test_v083_icon_choice_is_written_down_so_it_keeps_its_look(self):
        # schema 6: Icons gained "Follow theme" and made it the default. An install that never chose has to keep its color emoji,
        # whatever theme it picks later, so the upgrade stamps "Emoji" as explicit and keeps a copy of the old file first.
        self.assertNotIn("emoji", json.loads(fixture("dashboard.json"))["modules"]["general"]["settings"])
        mods = load_settings_fixture()["modules"]
        self.assertEqual(mods["general"]["settings"]["emoji"], "Emoji")
        stored = json.loads(ct.CONFIG_FILE.read_text(encoding="utf-8"))
        self.assertEqual(stored["modules"]["general"]["settings"]["emoji"], "Emoji")
        self.assertTrue(list(ct.BACKUP_DIR.glob("dashboard-*.json")), "the old file is copied to work/backups first")
        self.assertEqual(json.loads(sorted(ct.BACKUP_DIR.glob("dashboard-*.json"))[0].read_text(encoding="utf-8"))["schema"], 5)

    def test_loading_twice_changes_nothing(self):
        first = load_settings_fixture()
        again = ct.config_load()
        self.assertEqual(first["modules"]["pages"], again["modules"]["pages"])
        self.assertEqual(first["modules"]["tiles"], again["modules"]["tiles"])


class FileFixtures(unittest.TestCase):
    def test_layout_export_is_readable_by_this_build(self):
        j = json.loads(fixture("layout.countertop"))
        self.assertEqual(j["countertop"], "layout")
        self.assertLessEqual(j["format"], format_limit())
        box = j["pages"][0]["boxes"][0]
        for k in ("x", "y", "w", "h", "tiles"):
            self.assertIn(k, box)
        # the box fields added in v0.8.3 are optional on import, but a file that has them must keep them
        self.assertEqual(box["p"], {"x": 0, "y": 0, "w": 32, "h": 12})
        self.assertEqual(box["ts"], 1.2)
        self.assertTrue(j["pages"][0]["boxes"][2]["loff"])

    def test_theme_export_is_readable_by_this_build(self):
        j = json.loads(fixture("theme.countertop"))
        self.assertEqual(j["countertop"], "theme")
        self.assertLessEqual(j["format"], format_limit())
        self.assertEqual(j["values"]["mode"], "Light")
        self.assertIn(j["values"]["mode"], ["Dark", "Light"])       # the choices in tools/server/config.py
        for k in j["values"]:
            self.assertIn(k, ct.SCHEMA["look"]["settings"], "theme key %s is not a look setting" % k)


if __name__ == "__main__":
    unittest.main()
