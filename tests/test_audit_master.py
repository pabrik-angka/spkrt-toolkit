"""Unit test tools/audit_master.py (D-012 butir 6, D-013 butir 4).

Fixture DB dibuat langsung di sini agar tidak bergantung pada build_sqlite.
"""

import copy
import hashlib
import json
import sqlite3
import tempfile
import unittest
from pathlib import Path

import openpyxl

from tools.audit_master import (
    check_search,
    draw_samples,
    fallback_widths,
    run,
    unrepresentable,
)

PAGES = ("hal_lk_min", "hal_lk_max", "method_lk", "hal_s_min", "hal_s_max", "method_s")


def _sha(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


class Fixture:
    def __init__(self, root: Path):
        self.excel = root / "m.xlsx"
        self.mapping = root / "map.json"
        self.db = root / "m.sqlite"
        self.hierarchy = root / "h.json"
        self.report = root / "report.md"
        self._excel()
        entry = {"hal_lk": [2], "hal_s": [], "method_lk": "exact", "method_s": "none"}
        self.mapping.write_text(json.dumps({"1191031": entry}), encoding="utf-8")
        self._db()

    def _excel(self):
        wb = openpyxl.Workbook()
        ws = wb.active
        ws.title = "Lengkap"
        for _ in range(3):
            ws.append(["header"])
        ws.append([None, 11, None, None, 0, "KEL", None, None, "KELOMPOK"])
        ws.append([None, 11, 9, None, 0, "SUB", None, None, "SUBKELOMPOK"])
        ws.append([None, 11, 9, 1, 0, "KLS", None, None, "KELAS"])
        ws.append([None, 11, 9, 1, 31, "JASTIP", "01", "UMUM", "KOMODITAS"])
        ws.append([None, 11, 9, 1, 31, "LAINNYA", "02", "CAMPURAN", "KOMODITAS"])
        wb.save(self.excel)
        wb.close()

    def _db(self):
        rows = [
            (1, "1100000", "KEL", "KELOMPOK", 2, 2, "derived", None, None, "none"),
            (2, "1190000", "SUB", "SUBKELOMPOK", 2, 2, "derived", None, None, "none"),
            (3, "1191000", "KLS", "KELAS", 2, 2, "derived", None, None, "none"),
            (4, "1191031", "JASTIP", "KOMODITAS", 2, 2, "exact", None, None, "none"),
        ]
        conn = sqlite3.connect(str(self.db))
        conn.executescript(
            f"""
            CREATE TABLE komoditas(id INTEGER PRIMARY KEY, kode_kom TEXT, nama TEXT, level TEXT, {", ".join(PAGES)});
            CREATE TABLE kualitas(id INTEGER PRIMARY KEY, komoditas_id INTEGER REFERENCES komoditas(id),
                                  kode_kual TEXT, nama_kual TEXT);
            CREATE TABLE meta(key TEXT PRIMARY KEY, value TEXT);
            CREATE VIRTUAL TABLE komoditas_fts USING fts5(nama, kode_kom, content=komoditas,
                                  content_rowid=id, tokenize='trigram');
            CREATE VIRTUAL TABLE kualitas_fts USING fts5(nama_kual, content=kualitas,
                                  content_rowid=id, tokenize='trigram');
            """
        )
        conn.executemany("INSERT INTO komoditas VALUES (?,?,?,?,?,?,?,?,?,?)", rows)
        conn.executemany("INSERT INTO kualitas VALUES (?,?,?,?)", [(1, 4, "01", "UMUM"), (2, 4, "02", "CAMPURAN")])
        conn.executemany(
            "INSERT INTO meta VALUES (?,?)",
            [("excel_sha256", _sha(self.excel)), ("mapping_sha256", _sha(self.mapping)),
             ("count_komoditas", "4"), ("count_kualitas", "2")],
        )
        conn.execute("INSERT INTO komoditas_fts(komoditas_fts) VALUES('rebuild')")
        conn.execute("INSERT INTO kualitas_fts(kualitas_fts) VALUES('rebuild')")
        conn.commit()
        conn.close()

        node = None
        for (_, code, name, level, *pages), width in zip(reversed(rows[:3]), (4, 3, 2)):
            node_new = {"kode": code[:width], "kode_kom": code, "nama": name, "level": level,
                        **dict(zip(PAGES, pages)), "children": [node] if node else []}
            node = node_new
        self.hierarchy.write_text(
            json.dumps({"excel_sha256": _sha(self.excel), "items": [node]}), encoding="utf-8"
        )

    def sql(self, statement):
        conn = sqlite3.connect(str(self.db))
        conn.execute(statement)
        conn.commit()
        conn.close()

    @staticmethod
    def _edit_json(path, fn):
        data = json.loads(path.read_text(encoding="utf-8"))
        fn(data)
        path.write_text(json.dumps(data), encoding="utf-8")

    def edit_hierarchy(self, fn):
        self._edit_json(self.hierarchy, fn)

    def edit_mapping(self, fn):
        self._edit_json(self.mapping, fn)

    def add_excel_row(self, values):
        wb = openpyxl.load_workbook(self.excel)
        wb["Lengkap"].append(values)
        wb.save(self.excel)
        wb.close()

    def run(self, **kwargs):
        return run(self.excel, self.mapping, self.db, self.hierarchy, self.report, **kwargs)


class TestAuditMaster(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.fx = Fixture(Path(tmp.name))

    def test_clean_data_passes_and_known_finding_does_not_fail(self):
        before = _sha(self.fx.db)
        result = self.fx.run()
        self.assertEqual(result["failures"], [])
        self.assertTrue(any("DIKETAHUI (D-011)" in w for w in result["warnings"]))
        self.assertEqual(_sha(self.fx.db), before)

    def test_name_difference_fails(self):
        self.fx.sql("UPDATE komoditas SET nama = 'SALAH' WHERE id = 4")
        self.assertTrue(any(f.startswith("komoditas 1191031") for f in self.fx.run()["failures"]))

    def test_missing_and_extra_quality_rows_fail(self):
        self.fx.sql("UPDATE kualitas SET nama_kual = 'LAIN' WHERE id = 2")
        failures = self.fx.run()["failures"]
        self.assertTrue(any("hilang di DB" in f for f in failures))
        self.assertTrue(any("lebih di DB" in f for f in failures))

    def test_page_difference_fails(self):
        self.fx.sql("UPDATE komoditas SET hal_lk_max = 4 WHERE id = 4")
        self.assertTrue(any(f.startswith("halaman LK") for f in self.fx.run()["failures"]))

    def test_manual_results_are_not_overwritten(self):
        self.fx.run()
        text = self.fx.report.read_text(encoding="utf-8")
        line = next(x for x in text.splitlines() if x.startswith("| LK-E-01"))
        self.fx.report.write_text(text.replace(line, line[:-3] + " OK |"), encoding="utf-8")
        with self.assertRaises(RuntimeError):
            self.fx.run()
        self.fx.run(overwrite=True)

    def test_samples_are_deterministic_and_sized(self):
        mapping = {f"{i:07d}": {"method_lk": "exact", "method_s": "fallback_kelas"} for i in range(50)}
        first = draw_samples(mapping)
        self.assertEqual(first, draw_samples(mapping))
        self.assertEqual(len(first["LK-E"][1]), 20)
        self.assertEqual(len(first["S-F"][1]), 10)

    def test_multi_page_and_width_statistics(self):
        mapping = {
            "a": {"method_lk": "exact", "hal_lk": [2, 4]},
            "b": {"method_lk": "exact", "hal_lk": [2, 8]},
            "c": {"method_lk": "exact", "hal_lk": [2, 4, 6]},
            "d": {"method_lk": "fallback_kelas", "hal_lk": [2, 10]},
            "e": {"method_lk": "fallback_kelas", "hal_lk": [4]},
        }
        self.assertEqual([c for c, _ in unrepresentable(mapping, "lk", 2)], ["b", "c"])
        self.assertEqual(fallback_widths(mapping, "lk"), [(0, "e"), (8, "d")])

    def test_search_fails_when_index_misses_rows(self):
        conn = sqlite3.connect(str(self.fx.db))
        self.addCleanup(conn.close)
        conn.execute("INSERT INTO komoditas_fts(komoditas_fts) VALUES('delete-all')")
        failures, _ = check_search(conn)
        conn.rollback()
        self.assertTrue(failures)

    def test_hierarchy_field_mismatch_fails(self):
        self.fx.edit_hierarchy(lambda t: t["items"][0].update(nama="SALAH"))
        failures = self.fx.run()["failures"]
        self.assertTrue(any(f.startswith("hierarchy.json 1100000.nama") for f in failures))

    def test_hierarchy_missing_node_fails(self):
        self.fx.edit_hierarchy(lambda t: t["items"][0].update(children=[]))
        failures = self.fx.run()["failures"]
        self.assertIn("hierarchy.json: 1190000 hilang", failures)
        self.assertIn("hierarchy.json: 1191000 hilang", failures)

    def test_hierarchy_duplicate_node_fails(self):
        self.fx.edit_hierarchy(lambda t: t["items"].append(copy.deepcopy(t["items"][0])))
        failures = self.fx.run()["failures"]
        self.assertIn("hierarchy.json: 1100000 ganda", failures)

    def test_hierarchy_excel_hash_mismatch_fails(self):
        self.fx.edit_hierarchy(lambda t: t.update(excel_sha256="0" * 64))
        failures = self.fx.run()["failures"]
        self.assertIn("hierarchy.json: excel_sha256 tidak cocok", failures)

    def test_meta_mismatch_fails(self):
        self.fx.sql("UPDATE meta SET value = '999' WHERE key IN ('count_komoditas', 'mapping_sha256')")
        failures = self.fx.run()["failures"]
        self.assertTrue(any(f.startswith("meta.count_komoditas") for f in failures))
        self.assertTrue(any(f.startswith("meta.mapping_sha256") for f in failures))

    def test_fts_integrity_failure_is_reported(self):
        self.fx.sql("INSERT INTO kualitas_fts(kualitas_fts) VALUES('delete-all')")
        failures = self.fx.run()["failures"]
        self.assertTrue(any(f.startswith("FTS integrity-check kualitas_fts") for f in failures))

    def test_foreign_key_violation_is_reported(self):
        self.fx.sql("INSERT INTO kualitas VALUES (3, 999, '03', 'YATIM')")
        failures = self.fx.run()["failures"]
        self.assertTrue(any(f.startswith("foreign_key_check") for f in failures))

    def test_duplicate_hierarchy_code_in_excel_fails(self):
        self.fx.add_excel_row([None, 11, 9, 1, 0, "KLS2", None, None, "KELAS"])
        failures = self.fx.run()["failures"]
        self.assertTrue(any(f.startswith("kode hierarki ganda") for f in failures))

    def test_mapping_code_missing_in_db_fails(self):
        self.fx.edit_mapping(lambda m: m.update({"9999999": dict(m["1191031"])}))
        failures = self.fx.run()["failures"]
        self.assertIn("kode 9999999 hanya ada di mapping", failures)

    def test_old_schema_without_meta_aborts(self):
        self.fx.sql("DROP TABLE meta")
        with self.assertRaises(sqlite3.Error):
            self.fx.run()


if __name__ == "__main__":
    unittest.main()
