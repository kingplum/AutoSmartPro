# Hướng dẫn test 1 hóa đơn mẫu (Dry-run → Thao tác thật)

> **Nguyên tắc an toàn:** Không thay đổi `config/settings.json` (`dry_run_default: true`, `allow_live_automation_default: false`), không thêm bước nhấn nút Lưu tự động cho đến khi đã xác minh 1 hóa đơn test thủ công và kiểm tra chống trùng.

## Bước 1 — Cài đặt gói bổ sung trên Windows
```powershell
cd PDF2Accounting
.venv\Scripts\activate
pip install -r requirements.txt
```
Đảm bảo đã có `openpyxl>=3.1` để đọc nguồn Excel (`.xlsx`).

## Bước 2 — Chạy kiểm thử đơn vị (không chạm SmartPro)
```powershell
python -m unittest discover -s tests -v
```
Kết quả mong đợi: tất cả test pass (`test_validator.py`, `test_excel_reader.py`, `test_selectors.py`).

## Bước 3 — Khảo sát cửa sổ `NHẬP PHÁT SINH`
1. Mở SmartPro (quyền thường, KHÔNG Run as Administrator nếu PDF2Accounting chạy quyền thường), mở đúng màn hình **NHẬP PHÁT SINH**.
2. Kiểm tra tiêu đề cửa sổ đang mở nếu cần:
   ```powershell
   python tools_dump_controls.py --list-windows
   ```
3. Quét control bằng backend `win32` (tự fallback `win32gui.EnumChildWindows`, và nếu dùng `--backend auto` sẽ fallback `uia` khi win32 trả về 0 control):
   ```powershell
   python tools_dump_controls.py --title "NHẬP PHÁT SINH" --backend auto
   ```
4. Mở `data/smartpro_controls.json` và ghi lại cho từng ô cần nhập:
   - `class_name`
   - `control_id` (nếu khác `0` và cố định giữa 2 lần mở lại SmartPro)
   - `relative_rectangle` (`x`, `y`, `w`, `h`) — **không** chép `handle` hay `pid`!
   - Với lưới hàng hóa (`items_grid`): ghi `class_name` của grid và ước lượng `offset_click` (`dx`, `dy`) để click trúng ô đầu tiên của dòng 1.

## Bước 4 — Cập nhật `config/smartpro_selectors.json`
- Điền `match` + `relative_rect` cho từng control.
- Giữ `save_button: {}` trống.
- Không sửa `dry_run_default` hoặc `allow_live_automation_default`.

## Bước 5 — Test 1 hóa đơn mẫu ở chế độ DRY-RUN
1. Chạy `python main.py`.
2. Ở thanh **Nguồn**, chọn **PDF (.zip/.pdf)** hoặc **Excel (.xlsx)**.
3. Nhấn **Chọn file** → chọn 1 hóa đơn mẫu → nhấn **Đọc dữ liệu**.
4. Kiểm tra trong bảng & ô JSON bên phải:
   - Có đủ `source_type`, `source_ref`, `duplicate_key`.
   - Không có lỗi thiếu `invoice_number`, `invoice_date`, `seller_tax_code`, `buyer_tax_code`.
   - Không có lỗi lệch tổng dòng hàng (`items`) so với `subtotal` và kiểm tra cảnh báo `subtotal + vat != total`.
   - Nếu nạp nhiều hóa đơn, đọc log xem có cảnh báo trùng hóa đơn hay không.
5. Xác nhận 2 checkbox đang ở mặc định:
   - `[x]` **Mô phỏng (không thao tác SmartPro)**
   - `[ ]` **Cho phép thao tác thật**
6. Chọn dòng hóa đơn hợp lệ → nhấn **Chạy hóa đơn đang chọn**.
7. Kiểm tra log:
   - Thứ tự focus → nhập header → click `items_grid` → lặp `each` từng dòng `invoice.items` → phím `TAB`/`ENTER`/`DOWN` → `Screenshot: screenshots/before_save_<SốHĐ>.png` → `DỪNG TRƯỚC KHI LƯU`.

## Bước 6 — Test thao tác thật có kiểm soát (chỉ khi Bước 5 sạch lỗi)
1. Chuẩn bị **1 hóa đơn test** trong SmartPro (công ty test / chứng từ nháp chưa khóa sổ). Đóng mọi chứng từ trùng số HĐ.
2. Mở màn hình **NHẬP PHÁT SINH** trống.
3. Trên PDF2Accounting, bỏ tick **Mô phỏng**, tick **Cho phép thao tác thật**, nhấn **Chạy hóa đơn đang chọn** → đọc kỹ hộp thoại xác nhận → **Yes**.
4. **Không chạm chuột/phím** khi script chạy. Theo dõi:
   - Có focus đúng cửa sổ `NHẬP PHÁT SINH` không?
   - Từng selector có trả về đúng 1 control (hoặc phân biệt rõ qua `relative_rect`) không? Nếu báo `0 control` hoặc `mơ hồ`, script sẽ dừng an toàn — quay lại Bước 4 hiệu chỉnh `relative_rect` / `tolerance_px`.
   - Thứ tự `TAB` trong lưới `items_grid` có khớp cột thực tế không? Nếu lệch cột, chỉnh lại trình tự trong `scenarios/smartpro_entry.json`.
5. Sau khi script tự dừng:
   - Mở ảnh `screenshots/before_save_<SốHĐ>.png`.
   - Đối chiếu thủ công: số HĐ, ngày HĐ, MST, mã KH, TK Nợ/Có/Thuế, từng dòng hàng, VAT, tổng tiền.
   - Nếu sai bất kỳ trường nào: nhấn **Hủy / ESC** trong SmartPro (KHÔNG lưu), sửa selector/scenario rồi test lại từ Bước 5.
   - Chỉ khi khớp 100% mới tự nhấn **Lưu** thủ công và đối chiếu lại danh sách chứng từ SmartPro.

## Cấu trúc cột Excel (.xlsx) gợi ý
Dòng 1 là tiêu đề (không phân biệt hoa/thường hay dấu tiếng Việt). Có thể gộp nhiều dòng chung 1 hóa đơn nếu cùng `(Ký hiệu, Số HĐ, Ngày HĐ, MST bán)`:

| Cột bắt buộc/khuyến nghị | Tên alias hỗ trợ |
| --- | --- |
| `Ký hiệu` | `Seri HĐ`, `invoice_series` |
| `Số HĐ` | `Số hóa đơn`, `invoice_number` |
| `Ngày HĐ` | `Ngày hóa đơn`, `invoice_date` (`dd/mm/yyyy` hoặc ô Date) |
| `MST bán` | `MST người bán`, `seller_tax_code` |
| `MST mua` | `MST người mua`, `buyer_tax_code` |
| `Tên hàng` | `Hàng hóa dịch vụ`, `name` |
| `ĐVT` | `Đơn vị tính`, `unit` |
| `SL` | `Số lượng`, `quantity` |
| `Đơn giá` | `unit_price` |
| `Thuế suất` | `VAT`, `vat_rate` |
| `Thành tiền` | `amount` |
| `Tổng tiền chưa thuế` | `Tiền hàng`, `subtotal` |
| `Tiền thuế` | `Tổng tiền thuế`, `vat_amount` |
| `Tổng thanh toán` | `Tổng tiền thanh toán`, `total` |
| `Loại dòng` (tùy chọn) | `Tính chất`, `row_type` (`product`/`discount`/`note`/`promotion`) |
| `Số CT` (tùy chọn) | `Số chứng từ`, `document_number` |
