import copy
import json
import os
import shutil
import subprocess
import tempfile
from pathlib import Path
import sys
import unittest
from unittest.mock import patch
from urllib.error import HTTPError

from scripts import check_images, sync_heroes
from scripts.validate_heroes import DB, ROOT, validate


class Pipeline(unittest.TestCase):
    db = json.loads(DB.read_bytes())

    def test_corrupt_snapshots(self):
        def hero(data, name):
            return next(h for h in data if h["name"] == name)

        for label, change in {
            "empty form": lambda h: hero(h, "HULK")["forms"][1].update(skills=[]),
            "missing form": lambda h: hero(h, "HULK")["forms"].pop(),
            "missing tier": lambda h: h[0]["teamups"].pop(1),
            "no upgrades": lambda h: [s.pop("upgrade", None) for a in h for s in a["skills"]],
            "duplicate id": lambda h: h[0].update(id=h[1]["id"]),
            "empty stats": lambda h: h[0]["skills"][0].update(stats=[]),
            "missing icon": lambda h: h[0].update(avatar=""),
            "incomplete third loadout": lambda h: h[0]["teamups"][2].update(loadout_number=3),
            "invalid speed": lambda h: h[0]["base_stats"].update({"Movement Speed": "unknown m/s"}),
        }.items():
            with self.subTest(label=label):
                candidate = copy.deepcopy(self.db)
                change(candidate)
                with self.assertRaises(ValueError):
                    validate(candidate, self.db)

    def test_atomic_and_repeatable_post_processing(self):
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            for relative in ("scripts/post_process.js", "scripts/validate_heroes.py",
                             "js/translation-engine.js", "data/translations/skills.json",
                             "data/translations/teamups.json", "data/heroes.json"):
                target = root / relative
                target.parent.mkdir(exist_ok=True, parents=True)
                shutil.copyfile(ROOT / relative, target)

            def process():
                return subprocess.run(["node", "scripts/post_process.js"], cwd=root,
                                      capture_output=True, env=dict(os.environ, PYTHON=sys.executable))

            published = root / "data/heroes.json"
            run = process()
            self.assertEqual(run.returncode, 0, run.stderr)
            first = published.read_bytes()
            self.assertEqual(json.loads(first), self.db)
            self.assertEqual(process().returncode, 0)
            self.assertEqual(first, published.read_bytes())
            bad = copy.deepcopy(self.db)
            bad[0]["teamups"].pop()
            raw = root / "data/heroes.raw.json"
            raw.write_text(json.dumps(bad), encoding="utf8")
            self.assertNotEqual(process().returncode, 0)
            self.assertEqual(first, published.read_bytes())
            self.assertFalse((root / "data/heroes.json.tmp").exists())

    def test_new_complete_loadout(self):
        data = copy.deepcopy(self.db)
        pair = copy.deepcopy(data[0]["teamups"][:2])
        for tier in pair:
            tier["loadout_number"] = len(data[0]["teamups"]) // 2 + 1
        data[0]["teamups"].extend(pair)
        validate(data, self.db)

    def test_empty_variant_does_not_shift_indices(self):
        source = {"id": "sample", "title": "HULK", "roles": ["VANGUARD"], "avatar": "", "full_img": ""}
        data = {"id": "sample", "skills": [{"name": "Sample", "variantIndex": 1,
                "stats": [{"label": "Damage", "value": 0, "unit": "%"}]}],
                "variants": [{}, {"stats": [{"label": "Health", "value": "500"}]}]}
        parsed = sync_heroes.parse_static_hero(source, "window.__HERO_DATA__ = " + json.dumps(data))
        self.assertEqual(parsed["raw_forms"][0]["stats"], {})
        self.assertEqual(parsed["raw_forms"][1]["index"], 1)
        self.assertEqual(parsed["skills"][0]["stats"], [["Damage", "0%"]])

    def test_partner_is_stable(self):
        cmd = ("from scripts.sync_heroes import extract_partner_name as f;"
               "print(f('Enhanced Effect: Human Torch grants a field.', 'THE THING'))")
        for seed in ("1", "2", "42", "999"):
            result = subprocess.check_output([sys.executable, "-c", cmd], cwd=ROOT,
                                             env=dict(os.environ, PYTHONHASHSEED=seed))
            self.assertEqual(result.strip(), b"HUMAN TORCH")

    @patch("scripts.check_images.time.sleep")
    @patch("scripts.check_images.urllib.request.urlopen")
    def test_image_retries(self, request, sleep):
        url = "https://example.com/image"
        request.side_effect = HTTPError(url, 404, "missing", {}, None)
        self.assertEqual(check_images.check(url)[0], "error")
        self.assertEqual(request.call_count, 1)
        request.side_effect = TimeoutError()
        self.assertEqual(check_images.check(url)[0], "warning")
        self.assertEqual(sleep.call_count, 2)


if __name__ == "__main__":
    unittest.main()
