"""
tests/test_parse_mapping_halaman.py
Unit test untuk parser pemetaan kode komoditas ke halaman VPKRT27-LK & VPKRT27-S (T-002 / D-005).
"""

import json
import tempfile
import unittest
from pathlib import Path

from tools.parse_mapping_halaman import (
    build_class_ranges,
    build_mapping,
    extract_exact_code_pages,
    parse_kode_7digit,
)


class TestParseMappingHalaman(unittest.TestCase):
    def test_parse_kode_7digit_valid_and_invalid(self) -> None:
        parsed = parse_kode_7digit("0111001")
        self.assertEqual(
            parsed,
            {
                "kode_kom": "0111001",
                "kode_k": "01",
                "kode_sk": "011",
                "kode_kl": "0111",
            },
        )
        self.assertIsNone(parse_kode_7digit("1311001"))
        self.assertIsNone(parse_kode_7digit("01101"))
        self.assertIsNone(parse_kode_7digit("abc"))
        self.assertIsNone(parse_kode_7digit(None))

    def test_extract_exact_code_pages_lk_even_pages_only(self) -> None:
        valid_codes = {"0111001", "0111002", "9999999"}
        lk_texts = [
            "0111001",  # hal 1 (ganjil, diabaikan untuk LK)
            "Beras 0111001",  # hal 2 (genap)
            "0111001",  # hal 3 (ganjil, diabaikan untuk LK)
            "Jagung 0111002 dan 9999999",  # hal 4 (genap)
        ]
        res = extract_exact_code_pages(lk_texts, valid_codes, even_pages_only=True)
        self.assertEqual(res, {"0111001": [2], "0111002": [4]})

    def test_build_mapping_with_exact_and_class_fallback(self) -> None:
        valid_codes = {"0111001", "0111002", "0111999", "0211005", "0211999", "0311001"}
        lk_texts = [
            "",  # hal 1
            "0111001",  # hal 2
            "",
            "0111002",  # hal 4
        ]
        s_texts = [
            "",
            "0211005",  # hal 2
        ]

        mapping = build_mapping(valid_codes, lk_texts, s_texts)

        self.assertEqual(mapping["0111001"]["hal_lk"], [2])
        self.assertEqual(mapping["0111001"]["method_lk"], "exact")
        self.assertEqual(mapping["0111001"]["method_s"], "none")

        self.assertEqual(mapping["0111999"]["hal_lk"], [2, 4])
        self.assertEqual(mapping["0111999"]["method_lk"], "fallback_kelas")

        self.assertEqual(mapping["0211005"]["hal_s"], [2])
        self.assertEqual(mapping["0211005"]["method_s"], "exact")

        self.assertEqual(mapping["0211999"]["hal_s"], [2])
        self.assertEqual(mapping["0211999"]["method_s"], "fallback_kelas")

        self.assertEqual(mapping["0311001"]["hal_lk"], [])
        self.assertEqual(mapping["0311001"]["method_lk"], "none")
        self.assertEqual(mapping["0311001"]["hal_s"], [])
        self.assertEqual(mapping["0311001"]["method_s"], "none")

    def test_class_ranges_single_page(self) -> None:
        ranges = build_class_ranges({"0111001": [6]})
        self.assertEqual(ranges, {"0111": (6, 6)})

    def test_json_serialization_roundtrip(self) -> None:
        mapping = build_mapping({"0111001"}, ["", "0111001"], [])
        with tempfile.TemporaryDirectory() as tmpdir:
            out_path = Path(tmpdir) / "mapping_halaman.json"
            out_path.write_text(json.dumps(mapping), encoding="utf-8")
            loaded = json.loads(out_path.read_text(encoding="utf-8"))
            self.assertEqual(loaded["0111001"]["hal_lk"], [2])


if __name__ == "__main__":
    unittest.main()
