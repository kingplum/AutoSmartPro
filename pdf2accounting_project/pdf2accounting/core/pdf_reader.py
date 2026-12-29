from pathlib import Path

def read_pdf(pdf_path):
    import fitz
    path = Path(pdf_path)
    with fitz.open(path) as doc:
        pages = []
        for index, page in enumerate(doc, start=1):
            text = page.get_text("text", sort=True)
            pages.append({"page": index, "text": text})
        page_count = len(doc)
    full_text = "\n".join(p["text"] for p in pages)
    return {
        "filename": path.name,
        "path": str(path.resolve()),
        "page_count": page_count,
        "has_text_layer": bool(full_text.strip()),
        "pages": pages,
        "full_text": full_text,
    }
