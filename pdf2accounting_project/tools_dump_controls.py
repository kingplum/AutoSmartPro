"""
Khảo sát control trong cửa sổ SmartPro 'NHẬP PHÁT SINH'.

Mặc định đọc config/settings.json (backend='win32', smartpro_window_title_re='NHẬP PHÁT SINH').
Nếu win32 trả về 0 control, tự động fallback win32gui.EnumChildWindows rồi (nếu dùng
--backend auto hoặc --fallback-uia) mới fallback sang UIA.

Ví dụ chạy trên Windows:
  python tools_dump_controls.py
  python tools_dump_controls.py --title "NHẬP PHÁT SINH" --backend auto
  python tools_dump_controls.py --list-windows
"""

import argparse
from collections import Counter
import json
from pathlib import Path

from pdf2accounting.automation.smartpro import (
    TARGET_TITLE,
    find_entry_dialog,
    list_visible_windows,
    scan_entry_controls,
)


def load_settings(settings_path="config/settings.json"):
    path = Path(settings_path)
    if not path.exists():
        return {"backend": "win32", "smartpro_window_title_re": TARGET_TITLE}
    return json.loads(path.read_text(encoding="utf-8"))


def main():
    settings = load_settings()
    parser = argparse.ArgumentParser(
        description="Khảo sát control cửa sổ SmartPro 'NHẬP PHÁT SINH' (win32 / fallback uia)"
    )
    parser.add_argument(
        "--title",
        default=settings.get("smartpro_window_title_re", "NHẬP PHÁT SINH"),
        help="Từ khóa tiêu đề cửa sổ mục tiêu (không phân biệt dấu tiếng Việt).",
    )
    parser.add_argument(
        "--backend",
        choices=("auto", "win32", "uia"),
        default=settings.get("backend", "win32"),
        help="Backend quét: win32 (mặc định), uia, hoặc auto (win32 trước, fallback uia nếu 0 control).",
    )
    parser.add_argument(
        "--fallback-uia",
        action="store_true",
        help="Cho phép fallback sang UIA nếu backend win32 trả về 0 control.",
    )
    parser.add_argument(
        "--output",
        default="data/smartpro_controls.json",
        help="Đường dẫn file JSON xuất kết quả.",
    )
    parser.add_argument(
        "--list-windows",
        action="store_true",
        help="Chỉ liệt kê các cửa sổ đang mở để kiểm tra đúng tiêu đề SmartPro.",
    )
    args = parser.parse_args()

    if args.list_windows:
        backend = "win32" if args.backend == "auto" else args.backend
        windows = list_visible_windows(backend=backend)
        Path("data").mkdir(exist_ok=True)
        out = Path("data/visible_windows.json")
        out.write_text(json.dumps(windows, ensure_ascii=False, indent=2), encoding="utf-8")
        print(f"Tìm thấy {len(windows)} cửa sổ visible ({backend}). Lưu: {out}")
        for w in windows:
            print(f"  PID={w['pid']} | HWND={w['handle']} | class={w['class_name']!r} | {w['title']}")
        return

    primary_backend = "win32" if args.backend == "auto" else args.backend
    allow_uia = args.backend == "auto" or args.fallback_uia

    try:
        conn = find_entry_dialog(title_keyword=args.title, backend=primary_backend)
    except RuntimeError as exc:
        if allow_uia and primary_backend != "uia":
            print(f"[INFO] {exc} -> Thử fallback UIA...")
            conn = find_entry_dialog(title_keyword=args.title, backend="uia")
        else:
            raise

    scan = scan_entry_controls(conn, allow_uia_fallback=allow_uia)
    controls = scan["controls"]
    class_counts = Counter(c.get("class_name") or "(empty)" for c in controls)

    payload = {
        "target_query": args.title,
        "window": conn["title"],
        "pid": conn["pid"],
        "handle": conn["handle"],
        "class_name": conn["class_name"],
        "backend": conn["backend"],
        "scan_method": scan["method"],
        "window_rectangle": scan["window_rectangle"],
        "note": "handle và pid thay đổi mỗi lần mở lại SmartPro; chỉ dùng class_name, control_id và relative_rectangle để map selector.",
        "control_count": scan["count"],
        "class_summary": dict(class_counts.most_common()),
        "controls": controls,
    }

    output_path = Path(args.output)
    output_path.parent.mkdir(parents=True, exist_ok=True)
    output_path.write_text(json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8")

    print(
        f"Đã quét cửa sổ '{conn['title']}' | PID={conn['pid']} | HWND={conn['handle']} | "
        f"backend={conn['backend']} | method={scan['method']} | {scan['count']} control"
    )
    print(f"Đã ghi kết quả vào {output_path}")
    if class_counts:
        print("Thống kê class_name:")
        for cls_name, cnt in class_counts.most_common(12):
            print(f"  - {cls_name}: {cnt}")


if __name__ == "__main__":
    main()
