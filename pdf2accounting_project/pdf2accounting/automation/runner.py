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
    if "{" in raw or (
        raw[0] in ("^", "+", "%")
        and "CTRL+" not in raw.upper()
        and "SHIFT+" not in raw.upper()
        and "ALT+" not in raw.upper()
    ):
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


def _eval_condition(cond, resolve_fn, context):
    """Evaluate a simple, safe condition dict for 'if' branching without eval()."""
    if not isinstance(cond, dict):
        return False
    left = resolve_fn(str(cond.get("field", "")), context)
    op = str(cond.get("op", "not_empty")).lower()
    right = resolve_fn(str(cond.get("value", "")), context)

    if op == "not_empty":
        return bool(str(left).strip())
    if op == "empty":
        return not bool(str(left).strip())
    if op == "equals":
        return str(left).strip() == str(right).strip()
    if op == "not_equals":
        return str(left).strip() != str(right).strip()
    if op == "contains":
        return str(right).lower() in str(left).lower()
    if op in ("gt", "lt"):
        try:
            lv = float(str(left).replace(",", "."))
            rv = float(str(right).replace(",", "."))
            return lv > rv if op == "gt" else lv < rv
        except ValueError:
            return False
    raise WorkflowError(f"Toán tử điều kiện không hỗ trợ: {op}")


def _check_match_mode(actual, expected, mode="contains"):
    actual_s = str(actual or "")
    expected_s = str(expected or "")
    if mode == "not_empty":
        return bool(actual_s.strip())
    if mode == "equals":
        return actual_s.strip() == expected_s.strip()
    if mode == "regex":
        return bool(re.search(expected_s, actual_s))
    return expected_s in actual_s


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
                if obj is None:
                    return ""
                obj = obj[int(part)] if isinstance(obj, list) else obj.get(part) if isinstance(obj, dict) else obj[part]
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
                f"Selector '{target}' mơ hồ: nhiều control quá gần relative_rect "
                f"({scored[0][0]:.1f}px vs {scored[1][0]:.1f}px)."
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

    def _take_screenshot(self, name, context):
        resolved_name = self._resolve(name, context)
        path = Path("screenshots")
        path.mkdir(exist_ok=True)
        filename = path / (re.sub(r"[^A-Za-z0-9_.-]", "_", resolved_name) + ".png")
        self.log(f"Screenshot: {filename}")
        if not self.dry_run:
            from pyautogui import screenshot
            screenshot().save(filename)
        return filename

    def run(self, invoice):
        context = {"invoice": invoice}
        self._execute(self.scenario.get("actions", []), context)

    def _execute(self, actions, context):
        for step in actions:
            self._check_stop()
            action = step["action"]

            # 1) Loop over items
            if action == "each":
                path = step.get("items", "invoice.items").split(".")
                values = context
                for part in path:
                    values = values[part]
                skip_types = set(step.get("skip_row_types", []))
                only_types = set(step.get("only_row_types", []))
                max_items = step.get("max_items")
                processed = 0
                for index, item in enumerate(values):
                    row_type = item.get("row_type") if isinstance(item, dict) else None
                    if only_types and row_type not in only_types:
                        self.log(f"[SKIP] dòng #{index + 1} (chỉ chạy {sorted(only_types)})")
                        continue
                    if row_type in skip_types:
                        self.log(f"[SKIP] dòng #{index + 1} (row_type={row_type})")
                        continue
                    if max_items is not None and processed >= int(max_items):
                        self.log(f"[STOP LOOP] đạt giới hạn max_items={max_items}")
                        break
                    child = dict(context)
                    child["item"] = item
                    child["item_index"] = index
                    child["item_number"] = index + 1
                    processed += 1
                    self._execute(step.get("actions", []), child)
                continue

            # 2) Conditional branching
            if action == "if":
                cond = step.get("condition", {})
                matched = _eval_condition(cond, self._resolve, context)
                self.log(
                    f"[{'DRY' if self.dry_run else 'LIVE'}] if "
                    f"{cond.get('field')} {cond.get('op', 'not_empty')} {cond.get('value', '')!r} -> {matched}"
                )
                branch = step.get("then", []) if matched else step.get("else", [])
                if branch:
                    self._execute(branch, context)
                continue

            # 3) Exception handling & bounded retry (never auto-retry save actions)
            if action == "try":
                inner = step.get("actions", [])
                on_error = step.get("on_error", [])
                max_retries = int(step.get("max_retries", 0))
                delay_sec = float(step.get("retry_delay_sec", 0.5))
                on_fail = str(step.get("on_fail", "stop")).lower()

                # Safety guard: disallow retry if block mentions save_button
                if max_retries > 0 and any(a.get("target") == "save_button" for a in inner):
                    raise WorkflowError("Không cho phép tự động retry khối chứa thao tác lưu (save_button).")

                if self.dry_run:
                    self.log(
                        f"[DRY] try (max_retries={max_retries}, on_fail={on_fail}) "
                        f"[{len(inner)} bước | on_error: {len(on_error)} bước]"
                    )
                    self._execute(inner, context)
                    continue

                attempt = 0
                while True:
                    try:
                        self._execute(inner, context)
                        break
                    except WorkflowError as exc:
                        attempt += 1
                        if attempt <= max_retries:
                            self.log(f"[RETRY {attempt}/{max_retries}] lỗi: {exc}")
                            time.sleep(delay_sec)
                            continue
                        self.log(f"[EXCEPTION] {exc}")
                        if step.get("screenshot_on_error", True):
                            self._take_screenshot(step.get("error_screenshot", "error_${invoice.invoice_number}"), context)
                        if on_error:
                            self._execute(on_error, context)
                        if on_fail == "skip":
                            self.log("[EXCEPTION] bỏ qua khối lỗi theo cấu hình on_fail='skip'")
                            break
                        raise
                continue

            # 4) Basic log / wait / focus
            if action == "log":
                self.log(self._resolve(step.get("message", ""), context))
            elif action == "wait":
                seconds = float(step.get("seconds", 1))
                if self.dry_run:
                    self.log(f"[DRY] wait {seconds}s")
                else:
                    time.sleep(seconds)
            elif action == "wait_for_control":
                target = step["target"]
                timeout_sec = float(step.get("timeout_sec", 5))
                if self.dry_run:
                    self.log(f"[DRY] wait_for_control {target} (timeout={timeout_sec}s)")
                else:
                    deadline = time.time() + timeout_sec
                    last_err = None
                    while time.time() < deadline:
                        self._check_stop()
                        try:
                            ctrl = self._control(target)
                            if ctrl.is_visible() and ctrl.is_enabled():
                                self.log(f"Control '{target}' đã sẵn sàng.")
                                break
                        except Exception as exc:
                            last_err = exc
                        time.sleep(0.25)
                    else:
                        raise WorkflowError(f"Hết thời gian chờ control '{target}': {last_err}")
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

            # 5) Input / Verify Field / Click
            elif action in ("click", "set_text", "input", "type_text", "verify_text", "verify_field"):
                target = step["target"]
                value = self._resolve(step.get("value", ""), context)
                match_mode = str(step.get("match_mode", "contains")).lower()
                verify_after = bool(step.get("verify_after", False))

                if self.dry_run:
                    extra = []
                    if action in ("verify_field", "verify_text"):
                        extra.append(f"mode={match_mode}")
                    if verify_after:
                        extra.append("verify_after=true")
                    suffix = f" ({', '.join(extra)})" if extra else ""
                    self.log(
                        f"[DRY] {action} {target} {value!r}{suffix}"
                        if value != "" or action in ("verify_field", "verify_text")
                        else f"[DRY] {action} {target}{suffix}"
                    )
                    continue

                control = self._control(target)
                if action == "click":
                    self._click_with_offset(target, control)
                elif action in ("set_text", "input"):
                    if step.get("require_enabled", True) and not control.is_enabled():
                        raise WorkflowError(f"Ô nhập '{target}' đang bị khóa (disabled).")
                    try:
                        control.set_edit_text(value)
                    except Exception:
                        from pywinauto.keyboard import send_keys
                        self._click_with_offset(target, control)
                        if step.get("clear_first", True):
                            send_keys("^a")
                        send_keys(value, with_spaces=True)
                    if verify_after:
                        actual = control.window_text()
                        if not _check_match_mode(actual, value, match_mode):
                            raise WorkflowError(
                                f"Xác minh sau nhập thất bại tại '{target}': thực tế={actual!r}, mong đợi={value!r}"
                            )
                elif action == "type_text":
                    from pywinauto.keyboard import send_keys
                    self._click_with_offset(target, control)
                    send_keys(value, with_spaces=True)
                elif action in ("verify_text", "verify_field"):
                    if step.get("require_enabled", False) and not control.is_enabled():
                        raise WorkflowError(f"Ô nhập '{target}' đang disabled.")
                    if step.get("require_visible", True) and not control.is_visible():
                        raise WorkflowError(f"Ô nhập '{target}' đang bị ẩn.")
                    actual = control.window_text()
                    if not _check_match_mode(actual, value, match_mode):
                        raise WorkflowError(
                            f"Xác minh thất bại tại '{target}' (mode={match_mode}): thực tế={actual!r}, mong đợi={value!r}"
                        )

            # 6) Select (ComboBox / dropdown)
            elif action == "select":
                target = step["target"]
                value = self._resolve(step.get("value", ""), context)
                by = str(step.get("by", "text")).lower()
                if self.dry_run:
                    self.log(f"[DRY] select {target} by={by} value={value!r}")
                    continue
                control = self._control(target)
                if by == "index":
                    control.select(int(value))
                else:
                    try:
                        control.select(value)
                    except Exception:
                        from pywinauto.keyboard import send_keys
                        self._click_with_offset(target, control)
                        send_keys(value, with_spaces=True)
                        send_keys("{ENTER}")

            # 7) Search & select from SmartPro lookup popup (e.g. customer_code by tax code)
            elif action == "search_select":
                target = step["target"]
                query = self._resolve(step.get("query", step.get("value", "")), context)
                search_key = step.get("search_key", "ENTER")
                confirm_key = step.get("confirm_key", "ENTER")
                wait_sec = float(step.get("wait_sec", 0.5))
                if self.dry_run:
                    self.log(
                        f"[DRY] search_select {target} query={query!r} "
                        f"(search_key={search_key}, confirm_key={confirm_key}, wait={wait_sec}s)"
                    )
                    continue
                from pywinauto.keyboard import send_keys
                control = self._control(target)
                self._click_with_offset(target, control)
                send_keys("^a")
                send_keys(query, with_spaces=True)
                send_keys(format_send_keys(search_key))
                time.sleep(wait_sec)
                send_keys(format_send_keys(confirm_key))
                verify_target = step.get("verify_result_target")
                if verify_target:
                    res_ctrl = self._control(verify_target)
                    actual = res_ctrl.window_text()
                    if not actual.strip():
                        raise WorkflowError(
                            f"Tra cứu '{query}' tại '{target}' không trả về giá trị tại '{verify_target}'."
                        )

            # 8) Active cell typing & keyboard navigation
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
                self._take_screenshot(step.get("name", "capture"), context)
            else:
                raise WorkflowError(f"Action không hỗ trợ: {action}")
