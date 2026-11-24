"""
tools/parse_mapping_halaman.py
Parser otomatis ekstraksi pemetaan kode komoditas 7-digit (KK+S+C+KKK)
ke nomor halaman Kuesioner VPKRT27-LK dan VPKRT27-S sesuai D-005.
"""

import argparse
import json
import re
from pathlib import Path
from typing import Dict, List, Optional, Set, Tuple

import openpyxl
from pypdf import PdfReader

DEFAULT_BASE_DIR = Path(r"P:\My Drive\!DIST\SPKRT\spkrt-toolkit")
DEFAULT_EXCEL = (
    DEFAULT_BASE_DIR
    / "doc"
    / "04. Masterkode"
    / "Buku 5 Master Komoditas Kualitas SPKRT 2027_revisi Innas_16102026_3571_oke.xlsx"
)
DEFAULT_PDF_LK = (
    DEFAULT_BASE_DIR / "doc" / "02. Kuesioner" / "2026.10.21 Kuesioner VPKRT27-LK.pdf"
)
DEFAULT_PDF_S = (
    DEFAULT_BASE_DIR / "doc" / "02. Kuesioner" / "2026.10.21 Kuesioner VPKRT27-S.pdf"
)
DEFAULT_OUT_JSON = DEFAULT_BASE_DIR / "data" / "mapping_halaman.json"

KODE_7DIGIT_RE = re.compile(r"\b(0[1-9]|1[0-2])(\d)(\d)(\d{3})\b")


def parse_kode_7digit(raw: object) -> Optional[Dict[str, str]]:
    if raw is None:
        return None
    text = str(raw).strip()
    m = KODE_7DIGIT_RE.fullmatch(text)
    if not m:
        return None
    kk, s, c, kkk = m.groups()
    return {
        "kode_kom": f"{kk}{s}{c}{kkk}",
        "kode_k": kk,
        "kode_sk": f"{kk}{s}",
        "kode_kl": f"{kk}{s}{c}",
    }


def _normalize_code_part(val: object, width: int) -> Optional[str]:
    if val is None:
        return None
    text = str(val).strip()
    if not text or not text.isdigit():
        return None
    return text.zfill(width)


def load_master_codes_from_excel(excel_path: Path) -> Set[str]:
    wb = openpyxl.load_workbook(excel_path, read_only=True, data_only=True)
    valid_codes: Set[str] = set()
    try:
        target_sheet = "Lengkap" if "Lengkap" in wb.sheetnames else wb.sheetnames[0]
        ws = wb[target_sheet]
        for row in ws.iter_rows(values_only=True):
            if not row or len(row) < 5:
                continue
            kk = _normalize_code_part(row[1], 2)
            s = _normalize_code_part(row[2], 1)
            c = _normalize_code_part(row[3], 1)
            kkk = _normalize_code_part(row[4], 3)
            if kk and s and c and kkk and kkk != "000":
                candidate = f"{kk}{s}{c}{kkk}"
                parsed = parse_kode_7digit(candidate)
                if parsed:
                    valid_codes.add(parsed["kode_kom"])

            for cell in row:
                parsed = parse_kode_7digit(cell)
                if parsed:
                    valid_codes.add(parsed["kode_kom"])
    finally:
        wb.close()
    return valid_codes


def extract_pdf_page_texts(pdf_path: Path) -> List[str]:
    reader = PdfReader(str(pdf_path))
    return [page.extract_text() or "" for page in reader.pages]


def extract_exact_code_pages(
    page_texts: List[str],
    valid_codes: Set[str],
    even_pages_only: bool = False,
) -> Dict[str, List[int]]:
    code_pages: Dict[str, List[int]] = {}
    for idx, text in enumerate(page_texts):
        page_num = idx + 1
        if even_pages_only and (page_num % 2 != 0):
            continue
        for match in KODE_7DIGIT_RE.finditer(text):
            kode = match.group(0)
            if kode in valid_codes:
                pages = code_pages.setdefault(kode, [])
                if page_num not in pages:
                    pages.append(page_num)
    for kode in code_pages:
        code_pages[kode].sort()
    return code_pages


def build_class_ranges(exact_map: Dict[str, List[int]]) -> Dict[str, Tuple[int, int]]:
    class_pages: Dict[str, List[int]] = {}
    for kode, pages in exact_map.items():
        parsed = parse_kode_7digit(kode)
        if not parsed:
            continue
        kl = parsed["kode_kl"]
        class_pages.setdefault(kl, []).extend(pages)

    ranges: Dict[str, Tuple[int, int]] = {}
    for kl, pages in class_pages.items():
        if pages:
            ranges[kl] = (min(pages), max(pages))
    return ranges


def _format_range_pages(lo: int, hi: int) -> List[int]:
    return [lo] if lo == hi else [lo, hi]


def build_mapping(
    valid_codes: Set[str],
    lk_texts: List[str],
    s_texts: List[str],
) -> Dict[str, dict]:
    lk_exact = extract_exact_code_pages(lk_texts, valid_codes, even_pages_only=True)
    s_exact = extract_exact_code_pages(s_texts, valid_codes, even_pages_only=False)

    lk_class_ranges = build_class_ranges(lk_exact)
    s_class_ranges = build_class_ranges(s_exact)

    mapping: Dict[str, dict] = {}
    for kode in sorted(valid_codes):
        parsed = parse_kode_7digit(kode)
        assert parsed is not None
        kl = parsed["kode_kl"]

        if kode in lk_exact:
            hal_lk = lk_exact[kode]
            method_lk = "exact"
        elif kl in lk_class_ranges:
            lo, hi = lk_class_ranges[kl]
            hal_lk = _format_range_pages(lo, hi)
            method_lk = "fallback_kelas"
        else:
            hal_lk = []
            method_lk = "none"

        if kode in s_exact:
            hal_s = s_exact[kode]
            method_s = "exact"
        elif kl in s_class_ranges:
            lo, hi = s_class_ranges[kl]
            hal_s = _format_range_pages(lo, hi)
            method_s = "fallback_kelas"
        else:
            hal_s = []
            method_s = "none"

        mapping[kode] = {
            "kode_kom": kode,
            "kode_k": parsed["kode_k"],
            "kode_sk": parsed["kode_sk"],
            "kode_kl": kl,
            "hal_lk": hal_lk,
            "hal_s": hal_s,
            "method_lk": method_lk,
            "method_s": method_s,
        }

    return mapping


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Ekstrak pemetaan kode komoditas ke halaman VPKRT27-LK & VPKRT27-S"
    )
    parser.add_argument("--excel", type=Path, default=DEFAULT_EXCEL)
    parser.add_argument("--pdf-lk", type=Path, default=DEFAULT_PDF_LK)
    parser.add_argument("--pdf-s", type=Path, default=DEFAULT_PDF_S)
    parser.add_argument("--out", type=Path, default=DEFAULT_OUT_JSON)
    args = parser.parse_args()

    valid_codes = load_master_codes_from_excel(args.excel)
    lk_texts = extract_pdf_page_texts(args.pdf_lk)
    s_texts = extract_pdf_page_texts(args.pdf_s)

    mapping = build_mapping(valid_codes, lk_texts, s_texts)

    args.out.parent.mkdir(parents=True, exist_ok=True)
    with open(args.out, "w", encoding="utf-8") as f:
        json.dump(mapping, f, indent=2, ensure_ascii=False)

    lk_exact_count = sum(1 for v in mapping.values() if v["method_lk"] == "exact")
    lk_fb_count = sum(1 for v in mapping.values() if v["method_lk"] == "fallback_kelas")
    s_exact_count = sum(1 for v in mapping.values() if v["method_s"] == "exact")
    s_fb_count = sum(1 for v in mapping.values() if v["method_s"] == "fallback_kelas")

    print(f"[DONE] Total kode master divalidasi: {len(mapping)}")
    print(f"  LK -> exact: {lk_exact_count}, fallback_kelas: {lk_fb_count}")
    print(f"  S  -> exact: {s_exact_count}, fallback_kelas: {s_fb_count}")
    print(f"  Output JSON: {args.out}")


if __name__ == "__main__":
    main()
