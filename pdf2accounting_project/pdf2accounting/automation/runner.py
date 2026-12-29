import json
import re
import time
from pathlib import Path
from .selectors import SelectorStore
from .smartpro import find_entry_dialog, compute_relative_rect


class WorkflowError(RuntimeError):
    pass


def format_send_keys(key_spec):
    """
    Convert readable shortcut specs like 'TAB', 'SHIFT+TAB', 'CTRL+A', 'ENTER',
    'DOWN', 'F12' into pywinauto.keyboard.send_keys syntax.
    """
    raw = str(key_spec or "").strip()
    if not raw:
        raise WorkflowError("Thiếu tên phím cho action 'press'.")
    if "{" in raw or (raw[0] in ("^", "+", "%") and "CTRL+" not in raw.upper() and "SHIFT+" not in raw.upper() and "ALT+" not in raw.upper()):
        return raw

    parts = [p.strip().upper() for p in raw.split("+") if p.strip()]
    modifiers = ""
    key = parts[-1]
    for mod in parts[:-1]:
        if mod in ("CTRL", "CONTROL"):
            modifiers += "^"
        elif mod == "SHIFT":
            modifiers += "+"
        elif mod == "ALT":
            modifiers += "%"
        else:
            raise WorkflowError(f"Modifier phím không hỗ trợ: {mod}")

    if len(key) == 1:
        return f"{modifiers}{key.lower()}"
    return f"{modifiers}{{{key}}}"


class WorkflowRunner:
    def __init__(
        self,
        scenario_path,
        selector_path="config/smartpro_selectors.json",
        dry_run=True,
        log_callback=None,
        stop_event=None,
    ):
        self.scenario = json.loads(Path(scenario_path).read_text(encoding="utf-8"))
        self.selectors = SelectorStore(selector_path)
        self.dry_run = dry_run
        self.log = log_callback or print
        self.stop_event = stop_event
        self.window = None
        self.connection = None

    def _check_stop(self):
        if self.stop_event and self.stop_event.is_set():
            raise WorkflowError("Đã yêu cầu dừng workflow")

    def _resolve(self, value, context):
        if not isinstance(value, str):
            return value

        def repl(match):
            path = match.group(1).split(".")
            obj = context
            for part in path:
                obj = obj[int(part)] if isinstance(obj, list) else obj[part]
            return "" if obj is None else str(obj)

        return re.sub(r"\$\{([^}]+)\}", repl, value)

    def _pick_by_relative_rect(self, target, candidates, rel_spec, tolerance_px=24):
        """
        Narrow down identical class_name controls using a calibrated relative_rect
        inside NHẬP PHÁT SINH. Still fails loudly if no candidate is within tolerance
        or if two candidates tie closely.
        """
        win_rect = self.connection.get("rectangle")
        if not win_rect:
            r = self.window.element_info.rectangle
            win_rect = {"left": r.left, "top": r.top, "right": r.right, "bottom": r.bottom}

        target_x = float(rel_spec["x"])
        target_y = float(rel_spec["y"])
        scored = []
        for ctrl in candidates:
            r = ctrl.element_info.rectangle
            rel = compute_relative_rect(
                {"left": r.left, "top": r.top, "right": r.right, "bottom": r.bottom},
                win_rect,
            )
            dist = ((rel["x"] - target_x) ** 2 + (rel["y"] - target_y) ** 2) ** 0.5
            if dist <= tolerance_px:
                scored.append((dist, ctrl))

        scored.sort(key=lambda pair: pair[0])
        if len(scored) == 0:
            raise WorkflowError(
                f"Selector '{target}' có {len(candidates)} control trùng thuộc tính "
                f"nhưng không control nào nằm trong sai số {tolerance_px}px quanh relative_rect."
            )
        if len(scored) > 1 and (scored[1][0] - scored[0][0]) < 8:
            raise WorkflowError(
                f"Selector '{target}' mơ hồ: nhiều control quá gần relative_rect ({scored[0][0]:.1f}px vs {scored[1][0]:.1f}px)."
            )
        return scored[0][1]

    def _control(self, target):
        kwargs = self.selectors.get_match_kwargs(target)
        rel_spec = self.selectors.get_relative_rect(target)
        entry = self.selectors.get(target)
        if self.window is None:
            raise WorkflowError("Chưa kết nối cửa sổ")
        if not kwargs:
            raise WorkflowError(f"Selector '{target}' chưa có điều kiện match (class_name / control_id / name).")

        matches = self.window.descendants(**kwargs)
        if len(matches) == 1:
            return matches[0]
        if len(matches) > 1 and rel_spec:
            tolerance = int(entry.get("tolerance_px", 24))
            return self._pick_by_relative_rect(target, matches, rel_spec, tolerance_px=tolerance)
        raise WorkflowError(
            f"Selector '{target}' trả về {len(matches)} control; yêu cầu đúng 1 "
            "(hoặc bổ sung relative_rect đã hiệu chuẩn để phân biệt)."
        )

    def _click_with_offset(self, target, control):
        entry = self.selectors.get(target)
        offset = entry.get("offset_click")
        if isinstance(offset, dict) and ("dx" in offset or "dy" in offset):
            coords = (int(offset.get("dx", 8)), int(offset.get("dy", 8)))
            control.click_input(coords=coords)
        else:
            control.click_input()

    def run(self, invoice):
        context = {"invoice": invoice}
        self._execute(self.scenario.get("actions", []), context)

    def _execute(self, actions, context):
        for step in actions:
            self._check_stop()
            action = step["action"]
            if action == "each":
                path = step.get("items", "invoice.items").split(".")
                values = context
                for part in path:
                    values = values[part]
                skip_types = set(step.get("skip_row_types", []))
                for index, item in enumerate(values):
                    if isinstance(item, dict) and item.get("row_type") in skip_types:
                        self.log(f"[SKIP] dòng #{index + 1} (row_type={item.get('row_type')})")
                        continue
                    child = dict(context)
                    child["item"] = item
                    child["item_index"] = index
                    child["item_number"] = index + 1
                    self._execute(step.get("actions", []), child)
                continue

            if action == "log":
                self.log(self._resolve(step.get("message", ""), context))
            elif action == "wait":
                seconds = float(step.get("seconds", 1))
                if self.dry_run:
                    self.log(f"[DRY] wait {seconds}s")
                else:
                    time.sleep(seconds)
            elif action == "focus_window":
                title_re = self.scenario.get("window_title_re") or "NHẬP PHÁT SINH"
                backend = self.selectors.get_window_config().get("backend", "win32")
                if self.dry_run:
                    self.log(f"[DRY] focus_window title='{title_re}' backend={backend} (PID sẽ phát hiện động)")
                else:
                    self.connection = find_entry_dialog(title_keyword=title_re, backend=backend)
                    self.window = self.connection["window"]
                    self.window.set_focus()
                    self.log(
                        f"Đã focus {self.connection['title']} "
                        f"(PID={self.connection['pid']}, HWND={self.connection['handle']}, backend={backend})"
                    )
            elif action in ("click", "set_text", "type_text", "verify_text"):
                target = step["target"]
                value = self._resolve(step.get("value", ""), context)
                if self.dry_run:
                    self.log(f"[DRY] {action} {target} {value!r}" if value != "" else f"[DRY] {action} {target}")
                    continue
                control = self._control(target)
                if action == "click":
                    self._click_with_offset(target, control)
                elif action == "set_text":
                    try:
                        control.set_edit_text(value)
                    except Exception:
                        from pywinauto.keyboard import send_keys
                        self._click_with_offset(target, control)
                        send_keys("^a")
                        send_keys(value, with_spaces=True)
                elif action == "type_text":
                    from pywinauto.keyboard import send_keys
                    self._click_with_offset(target, control)
                    send_keys(value, with_spaces=True)
                elif action == "verify_text":
                    actual = control.window_text()
                    if value not in actual:
                        raise WorkflowError(f"Xác minh thất bại tại {target}: {actual!r}")
            elif action == "type_active":
                value = self._resolve(step.get("value", ""), context)
                self.log(f"[{'DRY' if self.dry_run else 'LIVE'}] type_active {value!r}")
                if not self.dry_run:
                    from pywinauto.keyboard import send_keys
                    send_keys("^a")
                    send_keys(value, with_spaces=True)
            elif action == "press":
                key = step["key"]
                encoded = format_send_keys(key)
                self.log(f"[{'DRY' if self.dry_run else 'LIVE'}] press {key} ({encoded})")
                if not self.dry_run:
                    from pywinauto.keyboard import send_keys
                    send_keys(encoded)
            elif action == "screenshot":
                name = self._resolve(step.get("name", "capture"), context)
                path = Path("screenshots")
                path.mkdir(exist_ok=True)
                filename = path / (re.sub(r"[^A-Za-z0-9_.-]", "_", name) + ".png")
                self.log(f"Screenshot: {filename}")
                if not self.dry_run:
                    from pyautogui import screenshot
                    screenshot().save(filename)
            else:
                raise WorkflowError(f"Action không hỗ trợ: {action}")
