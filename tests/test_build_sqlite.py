"""
tests/test_build_sqlite.py
Unit test untuk tools/build_sqlite.py sesuai spesifikasi final T-003 (D-010).
"""

import json
import sqlite3
import tempfile
import unittest
from pathlib import Path

import openpyxl

from tools.build_sqlite import (
    KomoditasRow,
    build_pipeline,
    check_fts5_trigram_support,
    compute_derived_ranges,
    normalize_code_part,
    split_page_list,
)


def _create_sample_excel(
    path: Path,
    extra_rows=None,
    duplicate_hierarchy: bool = False,
) -> None:
    wb = openpyxl.Workbook()
    ws = wb.active
    ws.title = "Lengkap"
    ws.append([None, "Judul Master"])
    ws.append(
        [
            None,
            "Kode Kelompok",
            "Kode Subkelompok",
            "Kode Kelas",
            "Kode Komoditas",
            "Nama Komoditas",
            "Kode Kualitas",
            "Nama Kualitas",
            "Level",
            "terpilih",
        ]
    )
    ws.append([None, "(1)", "(2)", "(3)", "(4)", "(5)", "(6)", "(7)", "(8)", "(9)"])

    rows = [
        [None, "01", None, "", "000", "MAKANAN", None, None, "KELOMPOK", None],
        [None, 1, 1, None, 0, "PADI-PADIAN", None, None, "SUBKELOMPOK", None],
        [None, 1, 1, 1, 0, "BERAS", None, None, "KELAS", None],
        [None, 1, 1, 1, 1, "BERAS LOKAL", "01", "118 SUPER", "KOMODITAS", 1],
        [None, 1, 1, 1, 1, "BERAS LOKAL", "01", "118 SUPER", "KOMODITAS", 0],
        [None, 1, 1, 1, 2, "BERAS IMPOR", 77, "77", "KOMODITAS", 1],
    ]
    if duplicate_hierarchy:
        rows.append([None, 1, 1, 1, 0, "BERAS DUPLIKAT", None, None, "KELAS", None])
    if extra_rows:
        rows.extend(extra_rows)

    for r in rows:
        ws.append(r)

    ws_master = wb.create_sheet("Master")
    ws_master.append([None, "Kode Kelompok", "Nama", None, "Kode SK", "Nama", None, "Kode Kelas", "Nama"])
    ws_master.append([None, "01", "MAKANAN", None, "011", "PADI-PADIAN", None, "0111", "BERAS"])

    wb.save(path)
    wb.close()


class TestBuildSqlite(unittest.TestCase):
    def test_split_page_list_empty_single_multiple(self) -> None:
        self.assertEqual(split_page_list([], "none"), (None, None, "none"))
        self.assertEqual(split_page_list(None, "exact"), (None, None, "none"))
        self.assertEqual(split_page_list([6], "exact"), (6, 6, "exact"))
        self.assertEqual(
            split_page_list([10, 2, 6], "fallback_kelas"), (2, 10, "fallback_kelas")
        )

    def test_normalize_code_part_and_hierarchy_padding(self) -> None:
        self.assertEqual(normalize_code_part(1, 2), "01")
        self.assertEqual(normalize_code_part("01", 2), "01")
        self.assertEqual(normalize_code_part(None, 1, default_if_empty="0"), "0")
        self.assertEqual(normalize_code_part("", 1, default_if_empty="0"), "0")
        self.assertEqual(normalize_code_part(0, 3, default_if_empty="000"), "000")
        with self.assertRaises(ValueError):
            normalize_code_part(None, 1)

    def test_compute_derived_ranges_prefers_exact_then_fallback(self) -> None:
        hierarchy = {
            "0100000": KomoditasRow("01", "010", "0100", "0100000", "K1", "KELOMPOK"),
            "0110000": KomoditasRow("01", "011", "0110", "0110000", "SK1", "SUBKELOMPOK"),
            "0111000": KomoditasRow("01", "011", "0111", "0111000", "KL1", "KELAS"),
            "0112000": KomoditasRow("01", "011", "0112", "0112000", "KL2", "KELAS"),
        }
        komoditas = {
            "0111001": KomoditasRow(
                "01", "011", "0111", "0111001", "A", "KOMODITAS", 4, 4, "exact", None, None, "none"
            ),
            "0111002": KomoditasRow(
                "01", "011", "0111", "0111002", "B", "KOMODITAS", 2, 10, "fallback_kelas", None, None, "none"
            ),
            "0112001": KomoditasRow(
                "01", "011", "0112", "0112001", "C", "KOMODITAS", 12, 16, "fallback_kelas", None, None, "none"
            ),
        }

        compute_derived_ranges(hierarchy, komoditas)

        # KL1 punya anak exact [4], sehingga mengabaikan anak fallback [2, 10]
        self.assertEqual(
            (hierarchy["0111000"].hal_lk_min, hierarchy["0111000"].hal_lk_max, hierarchy["0111000"].method_lk),
            (4, 4, "derived"),
        )
        # KL2 tidak punya exact, jadi pakai anak fallback [12, 16]
        self.assertEqual(
            (hierarchy["0112000"].hal_lk_min, hierarchy["0112000"].hal_lk_max, hierarchy["0112000"].method_lk),
            (12, 16, "derived"),
        )
        # SK1 & K1 menggabungkan anak hierarki [4, 16]; sisi S tetap none
        self.assertEqual(
            (hierarchy["0110000"].hal_lk_min, hierarchy["0110000"].hal_lk_max, hierarchy["0110000"].method_lk),
            (4, 16, "derived"),
        )
        self.assertEqual(
            (hierarchy["0100000"].hal_lk_min, hierarchy["0100000"].hal_lk_max, hierarchy["0100000"].method_lk),
            (4, 16, "derived"),
        )
        self.assertEqual(
            (hierarchy["0100000"].hal_s_min, hierarchy["0100000"].hal_s_max, hierarchy["0100000"].method_s),
            (None, None, "none"),
        )

    def test_trigram_unsupported_raises_clear_error(self) -> None:
        class FakeConn:
            def execute(self, sql: str):
                raise sqlite3.OperationalError("no such tokenizer: trigram")

        with self.assertRaises(RuntimeError) as ctx:
            check_fts5_trigram_support(FakeConn())  # type: ignore[arg-type]
        self.assertIn("trigram", str(ctx.exception).lower())

    def test_end_to_end_pipeline_meta_hierarchy_fts_and_validation(self) -> None:
        with tempfile.TemporaryDirectory() as tmpdir:
            tmp = Path(tmpdir)
            excel_path = tmp / "master.xlsx"
            mapping_path = tmp / "mapping.json"
            out_db = tmp / "out.sqlite"
            out_hier = tmp / "hierarchy.json"

            _create_sample_excel(excel_path)
            mapping = {
                "0111001": {"hal_lk": [2], "hal_s": [], "method_lk": "exact", "method_s": "none"},
                "0111002": {"hal_lk": [2, 4], "hal_s": [10], "method_lk": "fallback_kelas", "method_s": "exact"},
            }
            mapping_path.write_text(json.dumps(mapping), encoding="utf-8")

            res = build_pipeline(excel_path, mapping_path, out_db, out_hier)
            self.assertEqual(res["counts"]["KOMODITAS"], 2)
            self.assertEqual(res["counts"]["kualitas"], 3)  # duplikat tetap masuk
            self.assertTrue(any("Duplikat kualitas" in w for w in res["warnings"]))

            hier = json.loads(out_hier.read_text(encoding="utf-8"))
            self.assertEqual(hier["schema_version"], "1")
            self.assertEqual(len(hier["items"]), 1)
            k_node = hier["items"][0]
            self.assertEqual(k_node["kode"], "01")
            self.assertEqual(k_node["kode_kom"], "0100000")
            sk_node = k_node["children"][0]
            self.assertEqual(sk_node["kode"], "011")
            kl_node = sk_node["children"][0]
            self.assertEqual(kl_node["kode"], "0111")
            self.assertEqual(kl_node["children"], [])

            conn = sqlite3.connect(str(out_db))
            try:
                self.assertEqual(conn.execute("PRAGMA user_version").fetchone()[0], 1)
                meta = dict(conn.execute("SELECT key, value FROM meta").fetchall())
                self.assertEqual(meta["schema_version"], "1")
                self.assertEqual(meta["excel_filename"], "master.xlsx")
                self.assertEqual(meta["count_komoditas"], "5")
                self.assertEqual(meta["count_kualitas"], "3")
                self.assertIn("excel_sha256", meta)
                self.assertIn("mapping_sha256", meta)
                self.assertIn("build_utc", meta)

                fts_kom = conn.execute(
                    "SELECT k.kode_kom FROM komoditas_fts f JOIN komoditas k ON k.id = f.rowid "
                    "WHERE komoditas_fts MATCH 'LOKAL'"
                ).fetchall()
                self.assertEqual(fts_kom, [("0111001",)])

                fts_kual = conn.execute(
                    "SELECT COUNT(*) FROM kualitas_fts WHERE kualitas_fts MATCH 'SUP'"
                ).fetchone()[0]
                self.assertEqual(fts_kual, 2)

                short_kual = conn.execute(
                    "SELECT nama_kual FROM kualitas WHERE nama_kual LIKE '77%'"
                ).fetchall()
                self.assertEqual(short_kual, [("77",)])
            finally:
                conn.close()

            # Jalankan ulang (idempotent) dan pastikan jumlah baris tidak berlipat
            build_pipeline(excel_path, mapping_path, out_db, out_hier)
            conn2 = sqlite3.connect(str(out_db))
            try:
                self.assertEqual(conn2.execute("SELECT COUNT(*) FROM kualitas").fetchone()[0], 3)
            finally:
                conn2.close()

    def test_validation_fails_on_mapping_mismatch(self) -> None:
        with tempfile.TemporaryDirectory() as tmpdir:
            tmp = Path(tmpdir)
            excel_path = tmp / "master.xlsx"
            mapping_path = tmp / "mapping.json"
            _create_sample_excel(excel_path)
            mapping = {
                "0111001": {"hal_lk": [2], "hal_s": [], "method_lk": "exact", "method_s": "none"},
            }
            mapping_path.write_text(json.dumps(mapping), encoding="utf-8")

            with self.assertRaises(ValueError):
                build_pipeline(excel_path, mapping_path, tmp / "out.sqlite", tmp / "h.json")

    def test_validation_fails_on_duplicate_hierarchy_code(self) -> None:
        with tempfile.TemporaryDirectory() as tmpdir:
            tmp = Path(tmpdir)
            excel_path = tmp / "master.xlsx"
            mapping_path = tmp / "mapping.json"
            _create_sample_excel(excel_path, duplicate_hierarchy=True)
            mapping = {
                "0111001": {"hal_lk": [2], "hal_s": [], "method_lk": "exact", "method_s": "none"},
                "0111002": {"hal_lk": [4], "hal_s": [], "method_lk": "exact", "method_s": "none"},
            }
            mapping_path.write_text(json.dumps(mapping), encoding="utf-8")

            with self.assertRaises(ValueError):
                build_pipeline(excel_path, mapping_path, tmp / "out.sqlite", tmp / "h.json")


if __name__ == "__main__":
    unittest.main()
