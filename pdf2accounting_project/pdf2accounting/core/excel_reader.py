from collections import OrderedDict
from datetime import date, datetime, timedelta
from decimal import Decimal, InvalidOperation
from pathlib import Path
import re
import unicodedata
import xml.etree.ElementTree as ET
import zipfile

from .parser import make_duplicate_key


def _norm_header(value):
    text = unicodedata.normalize("NFD", str(value or ""))
    text = "".join(ch for ch in text if unicodedata.category(ch) != "Mn")
    text = text.replace("đ", "d").replace("Đ", "D").lower()
    text = re.sub(r"[^a-z0-9]+", " ", text).strip()
    return text


HEADER_ALIASES = {
    "document_number": {"so ct", "so chung tu", "document number", "voucher no", "so c tu"},
    "invoice_series": {"ky hieu", "seri", "seri hd", "mau so ky hieu", "invoice series", "series"},
    "invoice_number": {"so hd", "so hoa don", "invoice number", "invoice no", "so"},
    "invoice_date": {"ngay hd", "ngay hoa don", "invoice date", "ngay"},
    "seller_name": {"ten nguoi ban", "nguoi ban", "nha cung cap", "seller name", "supplier"},
    "seller_tax_code": {"mst ban", "mst nguoi ban", "ma so thue ban", "ma so thue nguoi ban", "seller tax code"},
    "buyer_name": {"ten nguoi mua", "nguoi mua", "khach hang", "buyer name", "customer"},
    "buyer_tax_code": {"mst mua", "mst nguoi mua", "ma so thue mua", "ma so thue nguoi mua", "buyer tax code"},
    "line_number": {"stt", "line number", "dong"},
    "row_type": {"loai dong", "tinh chat", "row type", "nature"},
    "name": {"ten hang", "ten hang hoa", "hang hoa dich vu", "dien giai", "name", "item name", "description"},
    "unit": {"dvt", "don vi tinh", "unit"},
    "quantity": {"sl", "so luong", "quantity", "qty"},
    "unit_price": {"don gia", "unit price", "price"},
    "discount_amount": {"chiet khau", "tien chiet khau", "ck", "discount amount", "discount line"},
    "vat_rate": {"thue suat", "vat rate", "vat", "ts gtgt", "thue gtgt"},
    "amount": {"thanh tien", "tien hang dong", "amount", "line amount"},
    "subtotal": {"tong tien chua thue", "tien hang", "chua thue", "subtotal", "cong tien hang"},
    "discount": {"tong tien chiet khau", "tong chiet khau", "invoice discount"},
    "vat_amount": {"tien thue", "tong tien thue", "tien thue gtgt", "vat amount", "thue"},
    "total": {"tong tien thanh toan", "tong thanh toan", "tong tien", "total", "grand total"},
}


def _map_columns(headers):
    mapping = {}
    for col_idx, raw_header in enumerate(headers):
        norm = _norm_header(raw_header)
        if not norm:
            continue
        for field, aliases in HEADER_ALIASES.items():
            if norm in aliases and field not in mapping:
                mapping[field] = col_idx
                break
    return mapping


def _to_decimal(value):
    if value is None or value == "":
        return None
    if isinstance(value, Decimal):
        return value
    if isinstance(value, (int, float)):
        return Decimal(str(value))
    text = str(value).strip()
    if not text:
        return None
    text = re.sub(r"[^\d,.-]", "", text)
    if not text or text in {"-", ".", ","}:
        return None
    # Distinguish Vietnamese format (1.250.000,50) from US format (1,250,000.50).
    if "," in text and "." in text:
        if text.rfind(",") > text.rfind("."):
            text = text.replace(".", "").replace(",", ".")
        else:
            text = text.replace(",", "")
    elif "." in text:
        parts = text.split(".")
        if len(parts) > 2 or (len(parts) == 2 and len(parts[1]) == 3 and parts[0].lstrip("-").isdigit()):
            text = text.replace(".", "")
    elif "," in text:
        parts = text.split(",")
        if len(parts) > 2 or (len(parts) == 2 and len(parts[1]) == 3 and parts[0].lstrip("-").isdigit()):
            text = text.replace(",", "")
        else:
            text = text.replace(",", ".")
    try:
        return Decimal(text)
    except InvalidOperation:
        return None


def _money_str(value):
    dec = _to_decimal(value)
    if dec is None:
        return None
    if dec == dec.to_integral_value():
        return str(int(dec))
    return str(dec.normalize())


def _clean_text(value):
    if value is None:
        return ""
    if isinstance(value, float) and value.is_integer():
        return str(int(value))
    return str(value).strip()


def _normalize_date(value):
    if value is None or value == "":
        return ""
    if isinstance(value, datetime):
        return value.strftime("%d/%m/%Y")
    if isinstance(value, date):
        return value.strftime("%d/%m/%Y")
    # Handle Excel serial numbers (1900 epoch with Lotus leap-year offset)
    if isinstance(value, (int, float)) and 20000 < float(value) < 80000:
        dt = datetime(1899, 12, 30) + timedelta(days=int(float(value)))
        return dt.strftime("%d/%m/%Y")
    text = str(value).strip()
    m_dmy = re.match(r"^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$", text)
    if m_dmy:
        return f"{int(m_dmy.group(1)):02d}/{int(m_dmy.group(2)):02d}/{m_dmy.group(3)}"
    m_ymd = re.match(r"^(\d{4})[/-](\d{1,2})[/-](\d{1,2})", text)
    if m_ymd:
        return f"{int(m_ymd.group(3)):02d}/{int(m_ymd.group(2)):02d}/{m_ymd.group(1)}"
    return text


def _normalize_vat_rate(value):
    if value is None or value == "":
        return ""
    if isinstance(value, (int, float)):
        num = float(value)
        if 0 < num < 1:
            return f"{round(num * 100)}%"
        return f"{round(num)}%"
    text = str(value).strip()
    m = re.search(r"(\d{1,2})\s*%?", text)
    return f"{m.group(1)}%" if m else text


def _normalize_row_type(value):
    norm = _norm_header(value)
    if "chiet khau" in norm or norm == "discount":
        return "discount"
    if "ghi chu" in norm or "dien giai" in norm or norm == "note":
        return "note"
    if "khuyen mai" in norm or norm == "promotion":
        return "promotion"
    return "product"


def _col_letter_to_index(cell_ref):
    letters = "".join(ch for ch in cell_ref if ch.isalpha()).upper()
    idx = 0
    for ch in letters:
        idx = idx * 26 + (ord(ch) - ord("A") + 1)
    return max(0, idx - 1)


def _read_rows_stdlib_xlsx(xlsx_path, sheet_name=None):
    """Lightweight stdlib .xlsx reader used only when openpyxl is not installed."""
    ns_main = {"m": "http://schemas.openxmlformats.org/spreadsheetml/2006/main"}
    with zipfile.ZipFile(xlsx_path, "r") as zf:
        names = set(zf.namelist())
        shared_strings = []
        if "xl/sharedStrings.xml" in names:
            root = ET.fromstring(zf.read("xl/sharedStrings.xml"))
            for si in root.findall("m:si", ns_main):
                parts = [t.text or "" for t in si.findall(".//m:t", ns_main)]
                shared_strings.append("".join(parts))

        target_name = None
        target_xml = "xl/worksheets/sheet1.xml"
        if "xl/workbook.xml" in names:
            wb_root = ET.fromstring(zf.read("xl/workbook.xml"))
            rels_map = {}
            if "xl/_rels/workbook.xml.rels" in names:
                rels_root = ET.fromstring(zf.read("xl/_rels/workbook.xml.rels"))
                for rel in rels_root:
                    rid = rel.attrib.get("Id")
                    target = rel.attrib.get("Target", "").lstrip("/")
                    if not target.startswith("xl/"):
                        target = f"xl/{target}"
                    if rid:
                        rels_map[rid] = target
            for sh in wb_root.findall(".//m:sheet", ns_main):
                name = sh.attrib.get("name", "Sheet1")
                rid = sh.attrib.get("{http://schemas.openxmlformats.org/officeDocument/2006/relationships}id", "")
                if sheet_name is None or name == sheet_name:
                    target_name = name
                    target_xml = rels_map.get(rid, target_xml)
                    break

        if target_xml not in names:
            sheet_candidates = sorted(n for n in names if n.startswith("xl/worksheets/sheet") and n.endswith(".xml"))
            if not sheet_candidates:
                raise ValueError("Không tìm thấy sheet dữ liệu trong file Excel.")
            target_xml = sheet_candidates[0]
            target_name = target_name or "Sheet1"

        ws_root = ET.fromstring(zf.read(target_xml))
        rows = []
        for row_el in ws_root.findall(".//m:sheetData/m:row", ns_main):
            row_dict = {}
            max_col = -1
            for c_el in row_el.findall("m:c", ns_main):
                ref = c_el.attrib.get("r", "")
                col_idx = _col_letter_to_index(ref) if ref else max_col + 1
                max_col = max(max_col, col_idx)
                c_type = c_el.attrib.get("t", "")
                v_el = c_el.find("m:v", ns_main)
                if c_type == "inlineStr":
                    val = "".join(t.text or "" for t in c_el.findall(".//m:t", ns_main))
                elif v_el is None or v_el.text is None:
                    val = None
                elif c_type == "s":
                    val = shared_strings[int(v_el.text)]
                elif c_type == "b":
                    val = v_el.text == "1"
                elif c_type == "str":
                    val = v_el.text
                else:
                    try:
                        num = float(v_el.text)
                        val = int(num) if num.is_integer() else num
                    except ValueError:
                        val = v_el.text
                row_dict[col_idx] = val
            if max_col >= 0:
                rows.append([row_dict.get(i) for i in range(max_col + 1)])
        return target_name or "Sheet1", rows


def _read_rows_openpyxl(xlsx_path, sheet_name=None):
    import openpyxl

    wb = openpyxl.load_workbook(xlsx_path, data_only=True, read_only=True)
    try:
        if sheet_name:
            if sheet_name not in wb.sheetnames:
                raise ValueError(f"Không tìm thấy sheet '{sheet_name}' trong file Excel.")
            ws = wb[sheet_name]
        else:
            ws = wb.active
        rows = [list(row) for row in ws.iter_rows(values_only=True)]
        return ws.title, rows
    finally:
        wb.close()


def read_excel_invoices(xlsx_path, sheet_name=None):
    """
    Read invoices from an .xlsx workbook and emit the exact same invoice + items
    schema produced by pdf2accounting.core.parser.parse_invoice.
    """
    path = Path(xlsx_path)
    if path.suffix.lower() != ".xlsx":
        raise ValueError(f"Chỉ hỗ trợ file .xlsx (nhận được: {path.suffix or 'không rõ'})")
    if not path.exists():
        raise FileNotFoundError(f"Không tìm thấy file Excel: {path}")

    try:
        import openpyxl  # noqa: F401
        resolved_sheet, raw_rows = _read_rows_openpyxl(path, sheet_name=sheet_name)
    except ImportError:
        resolved_sheet, raw_rows = _read_rows_stdlib_xlsx(path, sheet_name=sheet_name)

    if not raw_rows:
        raise ValueError("File Excel trống.")

    header_row_idx = None
    col_map = {}
    for idx, row in enumerate(raw_rows[:20]):
        candidate = _map_columns(row)
        if len(candidate) >= 3:
            header_row_idx = idx
            col_map = candidate
            break

    if header_row_idx is None:
        raise ValueError(
            "Không nhận diện được dòng tiêu đề cột Excel. "
            "Hãy kiểm tra các cột như: Số HĐ, Ngày HĐ, MST bán, MST mua, Tên hàng, SL, Đơn giá, Thành tiền."
        )

    def cell(row, field):
        idx = col_map.get(field)
        if idx is None or idx >= len(row):
            return None
        return row[idx]

    groups = OrderedDict()
    for offset, row in enumerate(raw_rows[header_row_idx + 1 :], start=header_row_idx + 2):
        if not row or not any(c is not None and str(c).strip() != "" for c in row):
            continue

        inv_number = _clean_text(cell(row, "invoice_number"))
        inv_series = _clean_text(cell(row, "invoice_series"))
        inv_date = _normalize_date(cell(row, "invoice_date"))
        seller_tax = _clean_text(cell(row, "seller_tax_code"))
        buyer_tax = _clean_text(cell(row, "buyer_tax_code"))
        group_key = (inv_series, inv_number, inv_date, seller_tax) if inv_number else (f"__ROW_{offset}", "", "", "")

        if group_key not in groups:
            groups[group_key] = {
                "rows": [],
                "invoice": {
                    "source_type": "excel",
                    "source_file": path.name,
                    "source_ref": "",
                    "duplicate_key": make_duplicate_key(seller_tax, inv_series, inv_number, inv_date),
                    "invoice_series": inv_series,
                    "invoice_number": inv_number,
                    "invoice_date": inv_date,
                    "document_number": _clean_text(cell(row, "document_number")),
                    "seller_name": _clean_text(cell(row, "seller_name")),
                    "seller_tax_code": seller_tax,
                    "buyer_name": _clean_text(cell(row, "buyer_name")),
                    "buyer_tax_code": buyer_tax,
                    "subtotal": _money_str(cell(row, "subtotal")),
                    "vat_amount": _money_str(cell(row, "vat_amount")),
                    "discount": _money_str(cell(row, "discount")),
                    "total": _money_str(cell(row, "total")),
                    "items": [],
                    "warnings": [],
                    "raw_text": "",
                },
            }

        entry = groups[group_key]
        entry["rows"].append(offset)
        inv = entry["invoice"]

        # Backfill header fields if first row of the invoice left them blank
        for header_field, fn in (
            ("document_number", _clean_text),
            ("seller_name", _clean_text),
            ("buyer_name", _clean_text),
            ("buyer_tax_code", _clean_text),
            ("subtotal", _money_str),
            ("vat_amount", _money_str),
            ("discount", _money_str),
            ("total", _money_str),
        ):
            if not inv.get(header_field):
                val = fn(cell(row, header_field))
                if val not in (None, ""):
                    inv[header_field] = val

        item_name = _clean_text(cell(row, "name"))
        item_amount = _money_str(cell(row, "amount"))
        qty_dec = _to_decimal(cell(row, "quantity"))
        unit_price = _money_str(cell(row, "unit_price"))

        if item_name or item_amount is not None or qty_dec is not None:
            raw_line_no = _to_decimal(cell(row, "line_number"))
            line_number = int(raw_line_no) if raw_line_no is not None else len(inv["items"]) + 1
            qty_val = int(qty_dec) if qty_dec is not None and qty_dec == qty_dec.to_integral_value() else (float(qty_dec) if qty_dec is not None else 0)
            row_type = _normalize_row_type(cell(row, "row_type"))
            inv["items"].append({
                "line_number": line_number,
                "page_number": 1,
                "row_type": row_type,
                "nature": _clean_text(cell(row, "row_type")) or row_type,
                "name": item_name,
                "unit": _clean_text(cell(row, "unit")),
                "quantity": qty_val,
                "unit_price": unit_price,
                "discount_amount": _money_str(cell(row, "discount_amount")),
                "vat_rate": _normalize_vat_rate(cell(row, "vat_rate")),
                "amount": item_amount,
            })

    invoices = []
    for entry in groups.values():
        inv = entry["invoice"]
        row_nums = entry["rows"]
        row_range = f"{row_nums[0]}" if len(row_nums) == 1 else f"{row_nums[0]}-{row_nums[-1]}"
        inv["source_ref"] = f"{path.name}::{resolved_sheet}#row={row_range}"

        warnings = inv["warnings"]
        if not inv["invoice_number"]:
            warnings.append("Thiếu số hóa đơn trong dòng Excel.")
        if not inv["invoice_date"]:
            warnings.append("Thiếu ngày hóa đơn trong dòng Excel.")
        if not inv["seller_tax_code"]:
            warnings.append("Thiếu MST người bán trong dòng Excel.")
        if not inv["buyer_tax_code"]:
            warnings.append("Thiếu MST người mua trong dòng Excel.")
        if inv["subtotal"] in (None, "") and inv["items"]:
            warnings.append("Excel không có cột/giá trị Tổng tiền chưa thuế (subtotal); cần kiểm tra trước khi chạy thật.")
        if inv["total"] in (None, ""):
            warnings.append("Thiếu tổng thanh toán (total) trong Excel.")
        if not inv["items"]:
            warnings.append("Không tìm thấy dòng hàng hóa hợp lệ cho hóa đơn này.")

        invoices.append(inv)

    return invoices
