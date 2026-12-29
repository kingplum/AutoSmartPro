# AutoSmartPro

Ứng dụng Windows hỗ trợ đọc hóa đơn từ **PDF (`.zip`/`.pdf`)** hoặc **Excel (`.xlsx`)**, chuẩn hóa về cùng một schema `invoice` + `items`, kiểm tra lỗi/trùng lặp và điều khiển SmartPro (`NHẬP PHÁT SINH`) qua kịch bản JSON có hỗ trợ xác nhận ô nhập, nhập liệu (`input`, `select`, `search_select`), lặp (`each`), rẽ nhánh (`if`) và xử lý ngoại lệ (`try`/`on_error`).

> **Cơ chế an toàn được giữ nguyên:** `backend: "win32"`, `dry_run_default: true`, `allow_live_automation_default: false`, không tự động lưu chứng từ, chặn retry tự động ở bước lưu (`save_button`), luôn chụp `screenshot` trước khi dừng.

## Hướng dẫn Pull / Install / Chạy thử trên Windows Local

### 1. Pull code mới nhất từ Git
Nếu đã clone repo trước đó:
```powershell
cd AutoSmartPro
git status
git pull origin main
```
Nếu clone mới từ GitHub (thay URL repo của bạn):
```powershell
git clone https://github.com/YOUR_ACCOUNT/AutoSmartPro.git
cd AutoSmartPro
```
*(Nếu đổi tên repo cũ `PDF2Accounting` trên GitHub sang `AutoSmartPro`, cập nhật remote local bằng: `git remote set-url origin https://github.com/YOUR_ACCOUNT/AutoSmartPro.git`)*

### 2. Tạo môi trường ảo & cài đặt thư viện
```powershell
py -3.12 -m venv .venv
.venv\Scripts\activate
python -m pip install --upgrade pip
pip install -r requirements.txt
```

### 3. Chạy kiểm thử đơn vị (an toàn, không chạm SmartPro)
```powershell
python -m unittest discover -s tests -v
```

### 4. Khảo sát cửa sổ `NHẬP PHÁT SINH` của SmartPro
Mở SmartPro và vào đúng màn hình **NHẬP PHÁT SINH** (cùng mức quyền user thường):
```powershell
python tools_dump_controls.py --list-windows
python tools_dump_controls.py --title "NHẬP PHÁT SINH" --backend auto
```
Kết quả lưu tại `data/smartpro_controls.json` (gồm `class_name`, `control_id`, `handle`, `relative_rectangle`).

### 5. Chạy thử ứng dụng
```powershell
python main.py
```
1. Chọn nguồn **PDF (.zip/.pdf)** hoặc **Excel (.xlsx)** → **Đọc dữ liệu**.
2. Kiểm tra schema & cảnh báo thiếu MST / số HĐ / lệch tổng / trùng HĐ.
3. Giữ nguyên `[x] Mô phỏng (không thao tác SmartPro)` và `[ ] Cho phép thao tác thật`.
4. Nhấn **Chạy hóa đơn đang chọn** để xem log dry-run từng bước trước khi hiệu chỉnh selector và test thật trên 1 hóa đơn nháp.

## Các loại bước kịch bản JSON (`scenarios/smartpro_entry.json`)

| Nhóm | Action | Công dụng |
| --- | --- | --- |
| Cửa sổ | `focus_window`, `wait_for_control` | Tìm động cửa sổ `NHẬP PHÁT SINH` theo Win32 và chờ ô nhập sẵn sàng |
| Xác nhận ô | `verify_field` (`verify_text`) | Kiểm tra ô hiển thị/enabled và giá trị khớp (`equals` / `contains` / `not_empty` / `regex`) |
| Nhập liệu | `input` (`set_text`), `select`, `search_select`, `type_active` | Nhập văn bản (tùy chọn `verify_after`), chọn dropdown ComboBox, tra cứu mã theo MST/từ khóa |
| Lặp & Rẽ nhánh | `each`, `if` | Lặp `invoice.items` (`skip_row_types`, `only_row_types`, `max_items`), rẽ nhánh theo điều kiện (`equals`, `contains`, `gt`, `lt`, `empty`, `not_empty`) |
| Ngoại lệ | `try` | Chạy khối bước có `max_retries`, `retry_delay_sec`, `screenshot_on_error`, `on_error`, `on_fail` (`stop`/`skip`); **chặn retry trên `save_button`** |
| Phím & Ảnh | `press`, `click`, `wait`, `screenshot`, `log` | Hỗ trợ `TAB`, `SHIFT+TAB`, `CTRL+A`, `ENTER`, `DOWN`, `F12`, chụp ảnh trước khi lưu |
