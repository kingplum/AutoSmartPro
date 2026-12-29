from pathlib import Path
import tempfile
import unittest
import xml.sax.saxutils as sx
import zipfile

from pdf2accounting.core.excel_reader import read_excel_invoices
from pdf2accounting.core.pipeline import process_input


def _make_minimal_xlsx(path, sheet_name, rows):
    def col_letter(idx):
        res = ""
        n = idx + 1
        while n:
            n, rem = divmod(n - 1, 26)
            res = chr(65 + rem) + res
        return res

    row_xml = []
    for r_idx, row in enumerate(rows, start=1):
        cells = []
        for c_idx, val in enumerate(row):
            if val is None:
                continue
            ref = f"{col_letter(c_idx)}{r_idx}"
            if isinstance(val, (int, float)):
                cells.append(f'<c r="{ref}"><v>{val}</v></c>')
            else:
                esc = sx.escape(str(val))
                cells.append(f'<c r="{ref}" t="inlineStr"><is><t>{esc}</t></is></c>')
        row_xml.append(f'<row r="{r_idx}">{"".join(cells)}</row>')

    sheet_xml = (
        '<?xml version="1.0" encoding="UTF-8"?>'
        '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'
        f'<sheetData>{"".join(row_xml)}</sheetData>'
        '</worksheet>'
    )
    wb_xml = (
        '<?xml version="1.0" encoding="UTF-8"?>'
        '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" '
        'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">'
        f'<sheets><sheet name="{sx.escape(sheet_name)}" sheetId="1" r:id="rId1"/></sheets>'
        '</workbook>'
    )
    rels_xml = (
        '<?xml version="1.0" encoding="UTF-8"?>'
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
        '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>'
        '</Relationships>'
    )
    content_types = (
        '<?xml version="1.0" encoding="UTF-8"?>'
        '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
        '<Default Extension="xml" ContentType="application/xml"/>'
        '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
        '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>'
        '<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>'
        '</Types>'
    )
    with zipfile.ZipFile(path, "w") as zf:
        zf.writestr("[Content_Types].xml", content_types)
        zf.writestr("xl/workbook.xml", wb_xml)
        zf.writestr("xl/_rels/workbook.xml.rels", rels_xml)
        zf.writestr("xl/worksheets/sheet1.xml", sheet_xml)


class TestExcelReader(unittest.TestCase):
    def test_reads_and_groups_excel_invoices(self):
        rows = [
            ["Ký hiệu", "Số HĐ", "Ngày HĐ", "MST bán", "MST mua", "Tên hàng", "ĐVT", "SL", "Đơn giá", "Thuế suất", "Thành tiền", "Tổng tiền chưa thuế", "Tiền thuế", "Tổng thanh toán"],
            ["1C26TAA", "0000101", "15/05/2026", "0101234567", "0309876543", "Giấy A4", "Ram", 10, 80000, "8%", 800000, 1000000, 80000, 1080000],
            ["1C26TAA", "0000101", "15/05/2026", "0101234567", "0309876543", "Bút bi", "Hộp", 4, 50000, "8%", 200000, 1000000, 80000, 1080000],
            ["1C26TAA", "", "16/05/2026", "", "0309876543", "Thiếu số HĐ và MST bán", "Cái", 1, 100000, "8%", 100000, 100000, 8000, 108000],
        ]
        with tempfile.TemporaryDirectory() as tmp:
            xlsx = Path(tmp) / "hoa_don_mau.xlsx"
            _make_minimal_xlsx(xlsx, "BangKe", rows)
            results = process_input(xlsx)

        self.assertEqual(len(results), 2)
        first = results[0]
        self.assertEqual(first["source_type"], "excel")
        self.assertEqual(first["source_ref"], "hoa_don_mau.xlsx::BangKe#row=2-3")
        self.assertEqual(len(first["items"]), 2)
        self.assertTrue(first["validation"]["valid"])

        second = results[1]
        self.assertFalse(second["validation"]["valid"])
        self.assertTrue(any("invoice_number" in e for e in second["validation"]["errors"]))
        self.assertTrue(any("seller_tax_code" in e for e in second["validation"]["errors"]))

    def test_empty_or_invalid_header_raises(self):
        with tempfile.TemporaryDirectory() as tmp:
            xlsx = Path(tmp) / "bad.xlsx"
            _make_minimal_xlsx(xlsx, "Sheet1", [["A", "B"], [1, 2]])
            with self.assertRaises(ValueError):
                read_excel_invoices(xlsx)


if __name__ == "__main__":
    unittest.main()
