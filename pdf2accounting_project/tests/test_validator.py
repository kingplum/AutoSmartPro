import unittest
from pdf2accounting.core.validator import validate_invoice, check_duplicates


class TestValidator(unittest.TestCase):
    def test_missing_required_fields(self):
        result = validate_invoice({})
        self.assertFalse(result["valid"])
        self.assertTrue(result["errors"])

    def test_valid_unified_invoice(self):
        invoice = {
            "source_type": "excel",
            "source_ref": "sample.xlsx::Sheet1#row=2-3",
            "duplicate_key": "0101234567|1C24TAA|0000123|15/05/2026",
            "invoice_series": "1C24TAA",
            "invoice_number": "0000123",
            "invoice_date": "15/05/2026",
            "seller_tax_code": "0101234567",
            "buyer_tax_code": "0309876543",
            "subtotal": "1000000",
            "vat_amount": "80000",
            "discount": "0",
            "total": "1080000",
            "items": [
                {"name": "Giấy A4", "row_type": "product", "amount": "600000"},
                {"name": "Mực in", "row_type": "product", "amount": "400000"},
            ],
            "warnings": [],
        }
        result = validate_invoice(invoice)
        self.assertTrue(result["valid"])
        self.assertEqual(result["errors"], [])

    def test_total_mismatch_warning(self):
        invoice = {
            "source_type": "pdf",
            "source_ref": "bundle.zip::hd1.pdf",
            "invoice_number": "0000124",
            "invoice_date": "16/05/2026",
            "seller_tax_code": "0101234567",
            "buyer_tax_code": "0309876543",
            "subtotal": "1000000",
            "vat_amount": "80000",
            "discount": "0",
            "total": "1090000",
            "items": [{"name": "Dịch vụ", "row_type": "product", "amount": "1000000"}],
        }
        result = validate_invoice(invoice)
        self.assertTrue(result["valid"])
        self.assertTrue(any("Lệch tổng tiền" in w for w in result["warnings"]))

    def test_item_sum_mismatch_error(self):
        invoice = {
            "source_type": "excel",
            "source_ref": "bad.xlsx::Sheet1#row=2",
            "invoice_number": "0000125",
            "invoice_date": "17/05/2026",
            "seller_tax_code": "0101234567",
            "buyer_tax_code": "0309876543",
            "subtotal": "1000000",
            "vat_amount": "80000",
            "total": "1080000",
            "items": [{"name": "Sai số", "row_type": "product", "amount": "900000"}],
        }
        result = validate_invoice(invoice)
        self.assertFalse(result["valid"])
        self.assertTrue(any("không khớp tổng chưa thuế" in e for e in result["errors"]))

    def test_duplicate_detection_warns_without_dropping(self):
        batch = [
            {"source_ref": "a.pdf", "duplicate_key": "010|1C|10|01/05/2026", "validation": {"valid": True, "errors": [], "warnings": []}},
            {"source_ref": "b.xlsx#row=2", "duplicate_key": "010|1C|10|01/05/2026", "validation": {"valid": True, "errors": [], "warnings": []}},
        ]
        dups = check_duplicates(batch)
        self.assertEqual(len(dups), 1)
        self.assertEqual(len(batch), 2)
        self.assertTrue(any("trùng hóa đơn" in w for w in batch[1]["validation"]["warnings"]))


if __name__ == "__main__":
    unittest.main()
