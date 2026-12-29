from decimal import Decimal, InvalidOperation


def validate_invoice(invoice):
    errors, warnings = [], list(invoice.get("warnings", []))
    for key in ("invoice_number", "invoice_date", "seller_tax_code", "buyer_tax_code"):
        if not invoice.get(key):
            errors.append(f"Thiếu trường bắt buộc: {key}")
    for key in ("subtotal", "vat_amount", "total"):
        if invoice.get(key) in (None, ""):
            errors.append(f"Chưa nhận diện được số liệu bắt buộc: {key}")
    if not invoice.get("items"):
        errors.append("Chưa có dòng hàng hóa được phân tích; không cho phép tự động nhập.")

    if not invoice.get("source_type"):
        warnings.append("Thiếu thông tin source_type (pdf/excel).")
    if not invoice.get("source_ref"):
        warnings.append("Thiếu thông tin source_ref để truy vết nguồn dữ liệu.")

    try:
        subtotal = Decimal(str(invoice.get("subtotal") or "0"))
        if invoice.get("items"):
            item_sum = Decimal("0")
            for item in invoice["items"]:
                amount = Decimal(str(item.get("amount") or "0"))
                if item.get("row_type") == "discount":
                    item_sum -= amount
                elif item.get("row_type") != "note":
                    item_sum += amount
            discount_for_check = Decimal(str(invoice.get("discount") or "0"))
            if item_sum != subtotal and item_sum - discount_for_check != subtotal:
                errors.append(
                    f"Tổng dòng hàng sau khi phân loại chiết khấu ({item_sum}) không khớp tổng chưa thuế ({subtotal})."
                )
        vat = Decimal(str(invoice.get("vat_amount") or "0"))
        discount = Decimal(str(invoice.get("discount") or "0"))
        total = Decimal(str(invoice.get("total") or "0"))
        # Nhiều hóa đơn ghi subtotal đã trừ chiết khấu; không tự suy luận cách hạch toán.
        if subtotal + vat == total:
            pass
        elif subtotal - discount + vat == total:
            pass
        elif invoice.get("total") not in (None, ""):
            warnings.append(
                f"Lệch tổng tiền: subtotal ({subtotal}) + vat ({vat}) != total ({total}); "
                "cần xác minh chiết khấu/làm tròn trước khi nhập."
            )
    except (InvalidOperation, TypeError):
        warnings.append("Không thể kiểm tra số tiền do định dạng chưa chuẩn.")

    return {"valid": not errors, "errors": errors, "warnings": list(dict.fromkeys(warnings))}


def check_duplicates(invoices):
    """
    Detect duplicate invoices within the loaded batch and append warnings
    without dropping records or altering dry-run / duplicate safety gates.
    """
    seen = {}
    duplicates = []
    for idx, inv in enumerate(invoices):
        key = inv.get("duplicate_key")
        if not key:
            continue
        if key in seen:
            first_ref = seen[key]
            msg = f"Cảnh báo trùng hóa đơn với {first_ref} (key={key})."
            validation = inv.setdefault("validation", {"valid": False, "errors": [], "warnings": []})
            if msg not in validation["warnings"]:
                validation["warnings"].append(msg)
            duplicates.append({"index": idx, "key": key, "first_ref": first_ref, "source_ref": inv.get("source_ref", "")})
        else:
            seen[key] = inv.get("source_ref") or inv.get("source_file") or f"row#{idx+1}"
    return duplicates
