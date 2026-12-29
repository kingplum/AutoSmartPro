# PDF2Accounting

Ứng dụng Windows hỗ trợ đọc hóa đơn từ **PDF (`.zip`/`.pdf`)** hoặc **Excel (`.xlsx`)**, chuẩn hóa về cùng một schema `invoice` + `items`, kiểm tra lỗi/trùng lặp và điều khiển SmartPro (`NHẬP PHÁT SINH`) qua kịch bản JSON an toàn.

> **Cơ chế an toàn được giữ nguyên:** `backend: "win32"`, `dry_run_default: true`, `allow_live_automation_default: false`, không tự động lưu chứng từ, luôn chụp `screenshot` trước bước lưu và dừng hẳn.

## Điểm mới ở đợt cập nhật này
- **Hỗ trợ đa nguồn PDF (.zip/.pdf) | Excel (.xlsx)** xuất cùng schema `invoice` + `items` kèm `source_type`, `source_ref`, `duplicate_key` và cảnh báo thiếu MST / thiếu số HĐ / lệch tổng / trùng HĐ.
- **`tools_dump_controls.py`** nhắm thẳng vào cửa sổ `NHẬP PHÁT SINH` (không phân biệt dấu), dùng backend `win32` trước + fallback `win32gui.EnumChildWindows` + tùy chọn fallback `uia` (`--backend auto`), xuất thêm `class_name`, `handle`, `relative_rectangle` (`x, y, w, h, rx, ry`).
- **`config/smartpro_selectors.json`** cấu trúc hóa theo `match` (`class_name` + `control_id`) + `relative_rect` + `offset_click` + `grid_navigation` cho lưới hàng hóa, không ghi cứng `handle`/`pid`.
- **`scenarios/smartpro_entry.json`** giữ vòng lặp `each` trên `invoice.items`, thêm điều hướng lưới bằng phím (`TAB`/`ENTER`/`DOWN`), `skip_row_types: ["note"]`, chụp `screenshot` trước bước lưu và dừng an toàn.
- **`HUONG_DAN_TEST_SMARTPRO.md`**: hướng dẫn kiểm thử 1 hóa đơn mẫu từ dry-run → thao tác thật.

## Chạy nhanh trên Windows
```powershell
cd PDF2Accounting
.venv\Scripts\activate
pip install -r requirements.txt
python -m unittest discover -s tests -v
python tools_dump_controls.py --title "NHẬP PHÁT SINH" --backend auto
python main.py
```
