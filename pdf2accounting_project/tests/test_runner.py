import json
from pathlib import Path
import tempfile
import unittest

from pdf2accounting.automation.runner import (
    WorkflowError,
    WorkflowRunner,
    _check_match_mode,
    _eval_condition,
    format_send_keys,
)


class TestScenarioRunner(unittest.TestCase):
    def test_format_send_keys_combos(self):
        self.assertEqual(format_send_keys("SHIFT+TAB"), "+{TAB}")
        self.assertEqual(format_send_keys("CTRL+A"), "^a")
        self.assertEqual(format_send_keys("ALT+F4"), "%{F4}")
        self.assertEqual(format_send_keys("ENTER"), "{ENTER}")
        self.assertEqual(format_send_keys("+{TAB}"), "+{TAB}")

    def test_eval_condition_operators(self):
        resolve = lambda s, ctx: s.replace("${row_type}", ctx["row_type"]).replace("${amount}", ctx["amount"])
        ctx = {"row_type": "discount", "amount": "50000"}
        self.assertTrue(_eval_condition({"field": "${row_type}", "op": "equals", "value": "discount"}, resolve, ctx))
        self.assertTrue(_eval_condition({"field": "${amount}", "op": "gt", "value": "1000"}, resolve, ctx))
        self.assertFalse(_eval_condition({"field": "${amount}", "op": "empty"}, resolve, ctx))

    def test_check_match_modes(self):
        self.assertTrue(_check_match_mode("HĐ 000123", "000123", "contains"))
        self.assertTrue(_check_match_mode("000123", "000123", "equals"))
        self.assertTrue(_check_match_mode("1C26TAA", r"^1C\d{2}TAA$", "regex"))
        self.assertFalse(_check_match_mode("   ", "", "not_empty"))

    def test_dry_run_supports_verify_select_search_loop_if_try(self):
        root = Path(__file__).resolve().parent.parent
        logs = []
        runner = WorkflowRunner(
            root / "scenarios/smartpro_entry.json",
            root / "config/smartpro_selectors.json",
            dry_run=True,
            log_callback=logs.append,
        )
        runner.run({
            "source_type": "excel",
            "source_ref": "mau.xlsx::Sheet1#row=2-4",
            "invoice_series": "1C26TAA",
            "invoice_number": "0000101",
            "invoice_date": "15/05/2026",
            "document_number": "PC001",
            "seller_tax_code": "0101234567",
            "subtotal": "950000",
            "vat_amount": "76000",
            "total": "1026000",
            "items": [
                {"row_type": "product", "name": "Giấy A4", "quantity": 10, "unit_price": "100000", "amount": "1000000", "vat_rate": "8%"},
                {"row_type": "note", "name": "Ghi chú", "quantity": 0, "unit_price": "0", "amount": "0", "vat_rate": ""},
                {"row_type": "discount", "name": "Chiết khấu", "quantity": 1, "unit_price": "50000", "amount": "50000", "vat_rate": "8%"},
            ],
        })
        joined = "\n".join(logs)
        self.assertIn("wait_for_control", joined)
        self.assertIn("select voucher_type", joined)
        self.assertIn("search_select customer_code", joined)
        self.assertIn("verify_field customer_code", joined)
        self.assertIn("verify_after=true", joined)
        self.assertIn("[SKIP] dòng #2", joined)
        self.assertIn("[CHIẾT KHẤU]", joined)
        self.assertIn("DỪNG TRƯỚC KHI LƯU", joined)

    def test_try_blocks_retry_on_save_button(self):
        scenario = {
            "window_title_re": "NHẬP PHÁT SINH",
            "actions": [
                {
                    "action": "try",
                    "max_retries": 2,
                    "actions": [{"action": "click", "target": "save_button"}],
                }
            ],
        }
        with tempfile.TemporaryDirectory() as tmp:
            sp = Path(tmp) / "bad.json"
            sel = Path(tmp) / "sel.json"
            sp.write_text(json.dumps(scenario), encoding="utf-8")
            sel.write_text(json.dumps({"window": {"title_re": "NHẬP PHÁT SINH"}, "controls": {"save_button": {}}}), encoding="utf-8")
            runner = WorkflowRunner(sp, sel, dry_run=True)
            with self.assertRaises(WorkflowError):
                runner.run({"items": []})


if __name__ == "__main__":
    unittest.main()
