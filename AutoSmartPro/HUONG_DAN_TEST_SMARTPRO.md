# Hướng dẫn test AutoSmartPro (Dry-run → Thao tác thật)

> **Nguyên tắc an toàn:** Không thay đổi `config/settings.json` (`dry_run_default: true`, `allow_live_automation_default: false`), không thêm bước nhấn nút Lưu tự động, và **không retry tự động** bất kỳ khối nào chứa `save_button`.

## Bước 1 — Pull code và cài đặt trên Windows
```powershell
git pull origin main
py -3.12 -m venv .venv
.venv\Scripts\activate
pip install -r requirements.txt
```
*(Nếu tạo repo mới từ gói ZIP tải về: giải nén `AutoSmartPro-updated.zip`, chép vào thư mục repo Git của bạn, rồi chạy `git add . && git commit -m "Rename to AutoSmartPro & add scenario actions" && git push`.)*

## Bước 2 — Chạy kiểm thử đơn vị (không chạm SmartPro)
```powershell
python -m unittest discover -s tests -v
```
Kiểm tra tất cả test trong `test_validator.py`, `test_excel_reader.py`, `test_selectors.py`, `test_runner.py` đều pass.

## Bước 3 — Khảo sát cửa sổ `NHẬP PHÁT SINH`
```powershell
python tools_dump_controls.py --list-windows
python tools_dump_controls.py --title "NHẬP PHÁT SINH" --backend auto
```
Mở `data/smartpro_controls.json` và lấy `class_name`, `control_id` (nếu cố định), `relative_rectangle` (`x`, `y`, `w`, `h`) để điền vào `config/smartpro_selectors.json`. Không chép `handle` hay `pid`.

## Bước 4 — Thiết lập kịch bản xác nhận ô, nhập liệu, lặp & ngoại lệ
Trong `scenarios/smartpro_entry.json`, bạn có thể kết hợp:
- **Xác nhận ô nhập**: `wait_for_control` trước khi thao tác; `verify_field` kiểm tra ô không rỗng / khớp số HĐ; bật `verify_after: true` trên bước `input`.
- **Nhập liệu**: `input` (ô text), `select` (`ComboBox`), `search_select` (gõ MST vào `customer_code` → nhấn `ENTER`/`F2` → chờ `wait_sec` → chọn `ENTER`).
- **Lặp & rẽ nhánh**: `each` lặp `invoice.items` với `skip_row_types: ["note"]` và `if` tách dòng `discount` khỏi dòng `product`.
- **Ngoại lệ**: bọc nhóm thao tác nhạy cảm trong `try` (vd `search_select` mã KH) với `max_retries`, `screenshot_on_error: true`, `on_error` ghi log hướng dẫn người dùng chọn tay và `on_fail: "stop"`.

## Bước 5 — Test 1 hóa đơn mẫu ở chế độ DRY-RUN
1. Chạy `python main.py`.
2. Chọn nguồn **PDF (.zip/.pdf)** hoặc **Excel (.xlsx)** → nạp 1 hóa đơn mẫu.
3. Kiểm tra không có lỗi MST, số HĐ, tổng tiền, trùng HĐ.
4. Giữ `[x] Mô phỏng (không thao tác SmartPro)` và `[ ] Cho phép thao tác thật`.
5. Nhấn **Chạy hóa đơn đang chọn** → rà soát toàn bộ log từng bước từ `focus_window` → `try`/`search_select` → `each`/`if` → `screenshot` → `DỪNG TRƯỚC KHI LƯU`.

## Bước 6 — Test thao tác thật có kiểm soát
1. Mở chứng từ nháp/test trống trong màn hình **NHẬP PHÁT SINH** của SmartPro.
2. Bỏ tick **Mô phỏng**, tick **Cho phép thao tác thật**, bấm **Chạy hóa đơn đang chọn** và xác nhận hộp thoại.
3. Không chạm chuột/phím cho đến khi script tự dừng và lưu `screenshots/before_save_<SốHĐ>.png`.
4. Đối chiếu 100% số tiền, MST, TK Nợ/Có/Thuế trước khi tự nhấn **Lưu** thủ công.
