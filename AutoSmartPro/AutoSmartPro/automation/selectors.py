from pathlib import Path
import json


PYWINAUTO_MATCH_KEYS = {
    "class_name",
    "class_name_re",
    "title",
    "title_re",
    "control_id",
    "control_type",
    "auto_id",
    "automation_id",
    "name",
    "found_index",
    "visible_only",
    "enabled_only",
    "friendly_class_name",
}


class SelectorStore:
    def __init__(self, path="config/smartpro_selectors.json"):
        self.path = Path(path)
        self.data = json.loads(self.path.read_text(encoding="utf-8"))

    def get(self, key):
        controls = self.data.get("controls", {})
        if key not in controls or controls[key] is None:
            raise KeyError(f"Chưa cấu hình selector: {key}")
        selector = controls[key]
        if not isinstance(selector, dict) or not any(v not in (None, "", {}, []) for v in selector.values()):
            raise ValueError(f"Selector {key} đang trống")
        return selector

    def get_match_kwargs(self, key):
        """
        Return only valid pywinauto descendants() filter arguments.
        Supports both legacy flat selectors and the new structured format
        using 'match' + 'relative_rect' + 'offset_click'.
        """
        entry = self.get(key)
        raw_match = entry.get("match") if isinstance(entry.get("match"), dict) else entry
        kwargs = {}
        for k, v in raw_match.items():
            if k in PYWINAUTO_MATCH_KEYS and v not in (None, ""):
                # Map UIA-style 'automation_id' to pywinauto's 'auto_id'
                target_key = "auto_id" if k == "automation_id" else k
                kwargs[target_key] = v
        return kwargs

    def get_relative_rect(self, key):
        entry = self.get(key)
        rel = entry.get("relative_rect")
        return rel if isinstance(rel, dict) and {"x", "y"}.issubset(rel.keys()) else None

    def get_grid_config(self):
        return self.data.get("grid_navigation", {})

    def get_window_config(self):
        return self.data.get("window", {})
