from pathlib import Path
import json
import tempfile
import unittest

from pdf2accounting.automation.selectors import SelectorStore
from pdf2accounting.automation.smartpro import normalize_title, compute_relative_rect


class TestSelectorsAndSmartProHelpers(unittest.TestCase):
    def test_normalize_vietnamese_title(self):
        self.assertIn("NHAP PHAT SINH", normalize_title("SmartPro - Nhập phát sinh chứng từ"))
        self.assertEqual(normalize_title("ĐẶT HÀNG"), "DAT HANG")

    def test_compute_relative_rect(self):
        win = {"left": 100, "top": 50, "right": 1100, "bottom": 550}
        ctrl = {"left": 250, "top": 150, "right": 450, "bottom": 180}
        rel = compute_relative_rect(ctrl, win)
        self.assertEqual(rel["x"], 150)
        self.assertEqual(rel["y"], 100)
        self.assertEqual(rel["w"], 200)
        self.assertEqual(rel["h"], 30)
        self.assertAlmostEqual(rel["rx"], 0.15)
        self.assertAlmostEqual(rel["ry"], 0.2)

    def test_structured_selector_kwargs_strips_metadata(self):
        payload = {
            "window": {"title_re": "NHẬP PHÁT SINH", "backend": "win32"},
            "controls": {
                "invoice_number": {
                    "match": {"class_name": "Edit", "control_id": 1024, "automation_id": ""},
                    "relative_rect": {"x": 200, "y": 110, "w": 160, "h": 24},
                    "offset_click": {"dx": 10, "dy": 10},
                    "notes": "ignore me",
                },
                "save_button": {},
            },
        }
        with tempfile.TemporaryDirectory() as tmp:
            p = Path(tmp) / "selectors.json"
            p.write_text(json.dumps(payload, ensure_ascii=False), encoding="utf-8")
            store = SelectorStore(p)
            kwargs = store.get_match_kwargs("invoice_number")
            self.assertEqual(kwargs, {"class_name": "Edit", "control_id": 1024})
            self.assertEqual(store.get_relative_rect("invoice_number")["x"], 200)
            with self.assertRaises(ValueError):
                store.get("save_button")

    def test_repo_settings_keep_safety_defaults(self):
        root = Path(__file__).resolve().parent.parent
        settings = json.loads((root / "config/settings.json").read_text(encoding="utf-8"))
        self.assertEqual(settings["backend"], "win32")
        self.assertTrue(settings["dry_run_default"])
        self.assertFalse(settings["allow_live_automation_default"])

    def test_repo_scenario_stops_before_save(self):
        root = Path(__file__).resolve().parent.parent
        scenario = json.loads((root / "scenarios/smartpro_entry.json").read_text(encoding="utf-8"))
        actions = scenario["actions"]
        self.assertTrue(any(a["action"] == "each" and a.get("items") == "invoice.items" for a in actions))
        self.assertTrue(any(a["action"] == "screenshot" for a in actions))
        self.assertFalse(any(a.get("target") == "save_button" for a in actions))


if __name__ == "__main__":
    unittest.main()
