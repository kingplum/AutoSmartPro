from pathlib import Path
from .zip_manager import extract_pdfs
from .pdf_reader import read_pdf
from .parser import parse_invoice
from .excel_reader import read_excel_invoices
from .validator import validate_invoice, check_duplicates


def _finalize_batch(invoices):
    for inv in invoices:
        inv["validation"] = validate_invoice(inv)
    check_duplicates(invoices)
    return invoices


def process_pdf(pdf_path, source_ref=None):
    path = Path(pdf_path)
    try:
        data = read_pdf(path)
        invoice = parse_invoice(data, source_ref=source_ref or path.name)
        invoice["validation"] = validate_invoice(invoice)
        return invoice
    except Exception as exc:
        return {
            "source_type": "pdf",
            "source_file": path.name,
            "source_ref": source_ref or path.name,
            "duplicate_key": "",
            "validation": {"valid": False, "errors": [str(exc)], "warnings": []},
        }


def process_zip(zip_path, work_dir):
    zip_name = Path(zip_path).name
    pdf_dir = Path(work_dir) / "extracted"
    paths = extract_pdfs(zip_path, pdf_dir)
    results = []
    for path in paths:
        ref = f"{zip_name}::{Path(path).name}"
        results.append(process_pdf(path, source_ref=ref))
    check_duplicates(results)
    return results


def process_excel(xlsx_path, sheet_name=None):
    invoices = read_excel_invoices(xlsx_path, sheet_name=sheet_name)
    return _finalize_batch(invoices)


def process_input(input_path, work_dir="data", sheet_name=None):
    """Unified entry point supporting PDF (.zip / .pdf) and Excel (.xlsx)."""
    suffix = Path(input_path).suffix.lower()
    if suffix == ".zip":
        return process_zip(input_path, work_dir)
    if suffix == ".pdf":
        return [process_pdf(input_path)]
    if suffix == ".xlsx":
        return process_excel(input_path, sheet_name=sheet_name)
    raise ValueError(f"Định dạng nguồn chưa hỗ trợ: {suffix}. Chỉ nhận .zip, .pdf hoặc .xlsx")
