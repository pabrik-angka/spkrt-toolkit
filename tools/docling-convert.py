from pathlib import Path
from docling.document_converter import DocumentConverter

pdf_path = Path(
    r"P:\My Drive\!DIST\SPKRT\spkrt-toolkit\doc\03. Tatacara\2026.10.23 Buku 4_Pemeriksaan Dokumen SPKRT 2027.pdf"
)
out_md = Path(r"P:\My Drive\!DIST\SPKRT\spkrt-toolkit\doc\docling\BL.md")
out_md.parent.mkdir(parents=True, exist_ok=True)

converter = DocumentConverter()
result = converter.convert(pdf_path, page_range=(3, 17))
out_md.write_text(result.document.export_to_markdown(), encoding="utf-8")