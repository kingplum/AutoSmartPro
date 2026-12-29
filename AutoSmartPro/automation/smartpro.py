import unicodedata


TARGET_TITLE = "NHAP PHAT SINH"


def normalize_title(value):
    """Normalize Vietnamese window titles for reliable matching."""
    value = unicodedata.normalize("NFD", value or "")
    value = "".join(ch for ch in value if unicodedata.category(ch) != "Mn")
    return value.replace("đ", "d").replace("Đ", "D").upper().strip()


def compute_relative_rect(control_rect, window_rect):
    """Return both pixel and ratio offsets relative to the target window top-left corner."""
    win_left = int(window_rect.get("left", 0))
    win_top = int(window_rect.get("top", 0))
    win_w = max(1, int(window_rect.get("right", win_left)) - win_left)
    win_h = max(1, int(window_rect.get("bottom", win_top)) - win_top)

    left = int(control_rect.get("left", 0))
    top = int(control_rect.get("top", 0))
    right = int(control_rect.get("right", left))
    bottom = int(control_rect.get("bottom", top))
    x = left - win_left
    y = top - win_top
    w = max(0, right - left)
    h = max(0, bottom - top)
    return {
        "x": x,
        "y": y,
        "w": w,
        "h": h,
        "rx": round(x / win_w, 4),
        "ry": round(y / win_h, 4),
        "rw": round(w / win_w, 4),
        "rh": round(h / win_h, 4),
    }


def list_visible_windows(backend="win32"):
    """Enumerate visible top-level windows for diagnosing missing SmartPro titles."""
    from pywinauto import Desktop

    items = []
    for window in Desktop(backend=backend).windows():
        try:
            if not window.is_visible():
                continue
            title = window.window_text() or ""
            if not title.strip():
                continue
            info = window.element_info
            rect = info.rectangle
            items.append({
                "title": title,
                "normalized_title": normalize_title(title),
                "pid": info.process_id,
                "handle": getattr(window, "handle", None),
                "class_name": getattr(info, "class_name", "") or "",
                "backend": backend,
                "rectangle": {
                    "left": rect.left,
                    "top": rect.top,
                    "right": rect.right,
                    "bottom": rect.bottom,
                    "width": max(0, rect.right - rect.left),
                    "height": max(0, rect.bottom - rect.top),
                },
            })
        except Exception:
            continue
    return items


def find_entry_dialog(title_keyword=TARGET_TITLE, backend="win32"):
    """
    Find the currently open SmartPro 'NHẬP PHÁT SINH' dialog.

    PID and HWND are discovered at runtime; they are never persisted because
    Windows assigns new values when SmartPro is restarted.
    """
    from pywinauto import Desktop

    needle = normalize_title(title_keyword or TARGET_TITLE)
    matches = []
    for window in Desktop(backend=backend).windows():
        try:
            title = window.window_text()
            if needle not in normalize_title(title):
                continue
            if not window.is_visible():
                continue
            info = window.element_info
            rect = info.rectangle
            matches.append({
                "window": window,
                "title": title,
                "pid": info.process_id,
                "handle": getattr(window, "handle", None),
                "class_name": getattr(info, "class_name", "") or "",
                "backend": backend,
                "rectangle": {
                    "left": rect.left,
                    "top": rect.top,
                    "right": rect.right,
                    "bottom": rect.bottom,
                    "width": max(0, rect.right - rect.left),
                    "height": max(0, rect.bottom - rect.top),
                },
            })
        except Exception:
            continue

    if not matches:
        raise RuntimeError(
            f"Không tìm thấy cửa sổ '{title_keyword}' (backend={backend}). "
            "Hãy mở SmartPro và mở màn hình nhập phát sinh trước."
        )
    if len(matches) > 1:
        details = ", ".join(
            f"title={item['title']!r}, pid={item['pid']}, hwnd={item['handle']}"
            for item in matches
        )
        raise RuntimeError(
            f"Tìm thấy {len(matches)} cửa sổ '{title_keyword}', không thể chọn an toàn: {details}"
        )
    return matches[0]


def _scan_with_pywinauto(window, window_rect, backend="win32"):
    controls = []
    for control in window.descendants():
        try:
            info = control.element_info
            rect = info.rectangle
            abs_rect = {
                "left": rect.left,
                "top": rect.top,
                "right": rect.right,
                "bottom": rect.bottom,
                "width": max(0, rect.right - rect.left),
                "height": max(0, rect.bottom - rect.top),
            }
            parent = None
            parent_handle = None
            try:
                parent = control.parent()
                parent_handle = getattr(parent, "handle", None) if parent else None
            except Exception:
                parent_handle = None
            controls.append({
                "name": info.name or "",
                "control_id": getattr(info, "control_id", None),
                "handle": getattr(control, "handle", None),
                "parent_handle": parent_handle,
                "automation_id": getattr(info, "automation_id", "") or "",
                "control_type": getattr(info, "control_type", "") or "",
                "class_name": getattr(info, "class_name", "") or "",
                "friendly_class_name": control.friendly_class_name(),
                "text": control.window_text() or "",
                "visible": control.is_visible(),
                "enabled": control.is_enabled(),
                "backend": backend,
                "rectangle": abs_rect,
                "relative_rectangle": compute_relative_rect(abs_rect, window_rect),
            })
        except Exception:
            continue
    return controls


def _scan_with_win32gui(hwnd, window_rect):
    """
    Fallback to the native Win32 child-window enumeration API.

    Some SmartPro/WinForms builds expose child HWNDs through EnumChildWindows
    even when pywinauto's descendants() returns an empty list.
    """
    import win32gui

    handles = []

    def collect(child_hwnd, _):
        handles.append(child_hwnd)
        return True

    win32gui.EnumChildWindows(hwnd, collect, None)
    controls = []
    for child_hwnd in handles:
        try:
            left, top, right, bottom = win32gui.GetWindowRect(child_hwnd)
            abs_rect = {
                "left": left,
                "top": top,
                "right": right,
                "bottom": bottom,
                "width": max(0, right - left),
                "height": max(0, bottom - top),
            }
            try:
                control_id = win32gui.GetDlgCtrlID(child_hwnd)
            except Exception:
                control_id = None
            try:
                parent_handle = win32gui.GetParent(child_hwnd)
            except Exception:
                parent_handle = None
            controls.append({
                "name": win32gui.GetWindowText(child_hwnd) or "",
                "control_id": control_id,
                "handle": child_hwnd,
                "parent_handle": parent_handle,
                "automation_id": "",
                "control_type": "",
                "class_name": win32gui.GetClassName(child_hwnd),
                "friendly_class_name": "",
                "text": win32gui.GetWindowText(child_hwnd) or "",
                "visible": bool(win32gui.IsWindowVisible(child_hwnd)),
                "enabled": bool(win32gui.IsWindowEnabled(child_hwnd)),
                "backend": "win32gui",
                "rectangle": abs_rect,
                "relative_rectangle": compute_relative_rect(abs_rect, window_rect),
            })
        except Exception:
            continue
    return controls


def scan_entry_controls(connection, allow_uia_fallback=False):
    """
    Scan dialog controls using primary backend (win32) + native Win32 fallback,
    with optional UIA fallback for diagnostic inspection.
    """
    window = connection["window"]
    window_rect = connection.get("rectangle")
    if not window_rect:
        r = window.element_info.rectangle
        window_rect = {"left": r.left, "top": r.top, "right": r.right, "bottom": r.bottom}

    primary_backend = connection.get("backend", "win32")
    controls = _scan_with_pywinauto(window, window_rect, backend=primary_backend)
    method = f"pywinauto_{primary_backend}"

    if not controls and primary_backend == "win32" and connection.get("handle"):
        controls = _scan_with_win32gui(connection["handle"], window_rect)
        method = "win32gui_fallback"

    if not controls and allow_uia_fallback and primary_backend != "uia":
        uia_conn = find_entry_dialog(title_keyword=connection["title"], backend="uia")
        controls = _scan_with_pywinauto(uia_conn["window"], uia_conn["rectangle"], backend="uia")
        method = "uia_fallback"

    return {
        "method": method,
        "count": len(controls),
        "window_rectangle": window_rect,
        "controls": controls,
    }
