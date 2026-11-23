"""
tools/recon_pdf.py
Analisis layout dan pola penomoran halaman pada kuesioner VPKRT27-LK dan VPKRT27-S
"""
import os
import re
from pathlib import Path
from pypdf import PdfReader

BASE_DIR = Path(r"P:\My Drive\!DIST\SPKRT\spkrt-toolkit")
PDF_LK = BASE_DIR / "doc" / "02. Kuesioner" / "2026.10.21 Kuesioner VPKRT27-LK.pdf"
PDF_S = BASE_DIR / "doc" / "02. Kuesioner" / "2026.10.21 Kuesioner VPKRT27-S.pdf"
OUT_MD = BASE_DIR / "doc" / "review.ai" / "recon_mapping_pola.md"

def inspect_pdf(pdf_path: Path, label: str):
    print(f"\n==================== {label} ====================")
    print(f"Path: {pdf_path}")
    if not pdf_path.exists():
        print(f"ERROR: {pdf_path} not found!")
        return None
    
    reader = PdfReader(str(pdf_path))
    num_pages = len(reader.pages)
    print(f"Total halaman: {num_pages}")
    
    pages_info = []
    
    for idx, page in enumerate(reader.pages):
        page_num = idx + 1
        text = page.extract_text() or ""
        lines = [line.strip() for line in text.split("\n") if line.strip()]
        
        # Cari indikasi nomor halaman cetak di header/footer
        # Biasanya di baris pertama atau baris terakhir
        header_sample = " | ".join(lines[:3]) if lines else ""
        footer_sample = " | ".join(lines[-3:]) if lines else ""
        
        # Cari angka halaman cetak (misal: "Halaman X", "- X -", atau angka tunggal di awal/akhir)
        hal_matches = re.findall(r"(?:halaman|hal\.?)\s*([0-9ivx]+)", text, re.IGNORECASE)
        
        # Cari pola blok kuesioner (misal: BLOK IV, BLOK V, dsb.)
        blok_matches = re.findall(r"BLOK\s+([IVXLCDM0-9]+[A-Z\.]*)", text, re.IGNORECASE)
        
        # Cari contoh kata kunci komoditas / tabel
        has_tabel_komoditas = bool(re.search(r"nama\s+komoditas|kode\s+komoditas|rincian\s+komoditas|satuan", text, re.IGNORECASE))
        
        pages_info.append({
            "page_num": page_num,
            "line_count": len(lines),
            "header": header_sample,
            "footer": footer_sample,
            "hal_matches": list(set(hal_matches)),
            "blok_matches": list(set(blok_matches)),
            "has_tabel_komoditas": has_tabel_komoditas,
            "sample_lines": lines[:10]
        })
        
    return {
        "label": label,
        "filename": pdf_path.name,
        "total_pages": num_pages,
        "pages": pages_info
    }

def main():
    info_lk = inspect_pdf(PDF_LK, "VPKRT27-LK")
    info_s = inspect_pdf(PDF_S, "VPKRT27-S")
    
    out_lines = [
        "# Hasil Recon Pola Layout & Halaman Kuesioner VPKRT27-LK dan VPKRT27-S",
        "",
        "Tanggal recon: Sesi T-001",
        "",
        "## Ringkasan Dokumen",
        "",
        f"- **VPKRT27-LK**: `{info_lk['filename']}` ({info_lk['total_pages']} halaman)",
        f"- **VPKRT27-S**: `{info_s['filename']}` ({info_s['total_pages']} halaman)",
        "",
        "---",
        "",
        "## 1. Analisis Kuesioner VPKRT27-LK",
        "",
        "### Struktur Blok & Halaman",
        "",
        "| Hal PDF | Blok Terdeteksi | Indikasi Hal Cetak | Ada Tabel Komoditas? | Header / Cuplikan |",
        "|---|---|---|---|---|"
    ]
    
    for p in info_lk["pages"]:
        blok_str = ", ".join(p["blok_matches"]) if p["blok_matches"] else "-"
        hal_str = ", ".join(p["hal_matches"]) if p["hal_matches"] else "-"
        tabel_str = "Ya" if p["has_tabel_komoditas"] else "Tidak"
        header_clean = p["header"][:60].replace("|", "/")
        out_lines.append(f"| {p['page_num']} | {blok_str} | {hal_str} | {tabel_str} | {header_clean} |")
        
    out_lines.extend([
        "",
        "---",
        "",
        "## 2. Analisis Kuesioner VPKRT27-S",
        "",
        "### Struktur Blok & Halaman",
        "",
        "| Hal PDF | Blok Terdeteksi | Indikasi Hal Cetak | Ada Tabel Komoditas? | Header / Cuplikan |",
        "|---|---|---|---|---|"
    ])
    
    for p in info_s["pages"]:
        blok_str = ", ".join(p["blok_matches"]) if p["blok_matches"] else "-"
        hal_str = ", ".join(p["hal_matches"]) if p["hal_matches"] else "-"
        tabel_str = "Ya" if p["has_tabel_komoditas"] else "Tidak"
        header_clean = p["header"][:60].replace("|", "/")
        out_lines.append(f"| {p['page_num']} | {blok_str} | {hal_str} | {tabel_str} | {header_clean} |")
        
    OUT_MD.parent.mkdir(parents=True, exist_ok=True)
    with open(OUT_MD, "w", encoding="utf-8") as f:
        f.write("\n".join(out_lines) + "\n")
        
    print(f"\n[DONE] Laporan recon berhasil ditulis ke: {OUT_MD}")

if __name__ == "__main__":
    main()
