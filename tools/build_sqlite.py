"""
tools/build_sqlite.py
Pipeline konversi Master Excel (sheet `Lengkap`) + `data/mapping_halaman.json`
menjadi `public/data/master-komoditas.sqlite` (dengan FTS5 trigram) dan `public/data/hierarchy.json`
sesuai spesifikasi final T-003 (D-010).
"""

import argparse
import hashlib
import json
import logging
import os
import sqlite3
import tempfile
from collections import Counter
from dataclasses import dataclass
from datetime import datetime, timezone
from pathlib import Path
from typing import Dict, List, Optional, Sequence, Set, Tuple

import openpyxl

DEFAULT_BASE_DIR = Path(r"P:\My Drive\!DIST\SPKRT\spkrt-toolkit")
DEFAULT_EXCEL = (
    DEFAULT_BASE_DIR
    / "doc"
    / "04. Masterkode"
    / "Buku 5 Master Komoditas Kualitas SPKRT 2027_revisi Innas_16102026_3571_oke.xlsx"
)
DEFAULT_MAPPING = DEFAULT_BASE_DIR / "data" / "mapping_halaman.json"
DEFAULT_OUT_DB = DEFAULT_BASE_DIR / "public" / "data" / "master-komoditas.sqlite"
DEFAULT_OUT_HIERARCHY = DEFAULT_BASE_DIR / "public" / "data" / "hierarchy.json"

VALID_LEVELS = ("KELOMPOK", "SUBKELOMPOK", "KELAS", "KOMODITAS")
HIERARCHY_LEVELS = ("KELOMPOK", "SUBKELOMPOK", "KELAS")
REFERENCE_COUNTS = {
    "KOMODITAS": 3213,
    "kualitas": 40998,
    "KELOMPOK": 12,
    "SUBKELOMPOK": 46,
    "KELAS": 131,
}
TEN_MB_BYTES = 10 * 1024 * 1024

logger = logging.getLogger("build_sqlite")


@dataclass
class KomoditasRow:
    kode_k: str
    kode_sk: str
    kode_kl: str
    kode_kom: str
    nama: str
    level: str
    hal_lk_min: Optional[int] = None
    hal_lk_max: Optional[int] = None
    method_lk: str = "none"
    hal_s_min: Optional[int] = None
    hal_s_max: Optional[int] = None
    method_s: str = "none"


@dataclass
class KualitasRow:
    kode_kom: str
    kode_kual: Optional[str]
    nama_kual: Optional[str]


@dataclass
class ExcelData:
    hierarchy: Dict[str, KomoditasRow]
    komoditas: Dict[str, KomoditasRow]
    kualitas: List[KualitasRow]
    unique_codes_by_level: Dict[str, Set[str]]
    raw_row_counts_by_level: Dict[str, int]
    master_kelas_count: Optional[int]
    warnings: List[str]


def compute_sha256(path: Path) -> str:
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(65536), b""):
            h.update(chunk)
    return h.hexdigest().lower()


def normalize_code_part(
    val: object, width: int, default_if_empty: Optional[str] = None
) -> str:
    if val is None:
        if default_if_empty is not None:
            return default_if_empty.zfill(width)
        raise ValueError("Komponen kode bernilai None tanpa default")
    if isinstance(val, bool):
        raise ValueError(f"Komponen kode tidak valid: {val!r}")
    if isinstance(val, int):
        text = str(val)
    elif isinstance(val, float) and val.is_integer():
        text = str(int(val))
    else:
        text = str(val).strip()

    if text == "":
        if default_if_empty is not None:
            return default_if_empty.zfill(width)
        raise ValueError("Komponen kode kosong tanpa default")
    if not text.isdigit():
        raise ValueError(f"Komponen kode bukan digit: {val!r}")
    if len(text) > width:
        raise ValueError(f"Komponen kode {text!r} melebihi panjang {width}")
    return text.zfill(width)


def normalize_optional_text(val: object) -> Optional[str]:
    if val is None:
        return None
    if isinstance(val, float) and val.is_integer():
        text = str(int(val)).strip()
    else:
        text = str(val).strip()
    return text if text != "" else None


def split_page_list(
    pages: Optional[Sequence[int]], method: str
) -> Tuple[Optional[int], Optional[int], str]:
    if not pages or method == "none":
        return None, None, "none"
    int_pages = [int(p) for p in pages]
    return min(int_pages), max(int_pages), method


def _aggregate_child_ranges(
    children: Sequence[KomoditasRow], side: str, prefer_exact: bool
) -> Tuple[Optional[int], Optional[int], str]:
    min_attr = f"hal_{side}_min"
    max_attr = f"hal_{side}_max"
    method_attr = f"method_{side}"

    with_pages = [
        c
        for c in children
        if getattr(c, min_attr) is not None and getattr(c, max_attr) is not None
    ]
    if not with_pages:
        return None, None, "none"

    selected = with_pages
    if prefer_exact:
        exact_children = [c for c in with_pages if getattr(c, method_attr) == "exact"]
        if exact_children:
            selected = exact_children

    lo = min(getattr(c, min_attr) for c in selected)
    hi = max(getattr(c, max_attr) for c in selected)
    return lo, hi, "derived"


def compute_derived_ranges(
    hierarchy: Dict[str, KomoditasRow], komoditas: Dict[str, KomoditasRow]
) -> None:
    kom_by_kl: Dict[str, List[KomoditasRow]] = {}
    for row in komoditas.values():
        kom_by_kl.setdefault(row.kode_kl, []).append(row)

    kelas_by_sk: Dict[str, List[KomoditasRow]] = {}
    sk_by_k: Dict[str, List[KomoditasRow]] = {}

    for row in hierarchy.values():
        if row.level == "KELAS":
            children = kom_by_kl.get(row.kode_kl, [])
            row.hal_lk_min, row.hal_lk_max, row.method_lk = _aggregate_child_ranges(
                children, "lk", prefer_exact=True
            )
            row.hal_s_min, row.hal_s_max, row.method_s = _aggregate_child_ranges(
                children, "s", prefer_exact=True
            )
            kelas_by_sk.setdefault(row.kode_sk, []).append(row)
        elif row.level == "SUBKELOMPOK":
            sk_by_k.setdefault(row.kode_k, []).append(row)

    for row in hierarchy.values():
        if row.level == "SUBKELOMPOK":
            children = kelas_by_sk.get(row.kode_sk, [])
            row.hal_lk_min, row.hal_lk_max, row.method_lk = _aggregate_child_ranges(
                children, "lk", prefer_exact=False
            )
            row.hal_s_min, row.hal_s_max, row.method_s = _aggregate_child_ranges(
                children, "s", prefer_exact=False
            )

    for row in hierarchy.values():
        if row.level == "KELOMPOK":
            children = sk_by_k.get(row.kode_k, [])
            row.hal_lk_min, row.hal_lk_max, row.method_lk = _aggregate_child_ranges(
                children, "lk", prefer_exact=False
            )
            row.hal_s_min, row.hal_s_max, row.method_s = _aggregate_child_ranges(
                children, "s", prefer_exact=False
            )


def _count_master_kelas(wb: openpyxl.Workbook) -> Optional[int]:
    if "Master" not in wb.sheetnames:
        return None
    ws_master = wb["Master"]
    kelas_codes: Set[str] = set()
    for row in ws_master.iter_rows(min_row=2, values_only=True):
        if not row or len(row) <= 7:
            continue
        raw_kl = row[7]
        if raw_kl is None:
            continue
        text = str(raw_kl).strip()
        if text:
            kelas_codes.add(text)
    return len(kelas_codes)


def load_excel_lengkap(excel_path: Path) -> ExcelData:
    wb = openpyxl.load_workbook(excel_path, read_only=True, data_only=True)
    warnings: List[str] = []
    try:
        if "Lengkap" not in wb.sheetnames:
            raise ValueError(f"Sheet 'Lengkap' tidak ditemukan di {excel_path}")

        ws = wb["Lengkap"]
        hierarchy: Dict[str, KomoditasRow] = {}
        komoditas: Dict[str, KomoditasRow] = {}
        kualitas: List[KualitasRow] = []
        unique_codes_by_level: Dict[str, Set[str]] = {lv: set() for lv in VALID_LEVELS}
        raw_row_counts_by_level: Dict[str, int] = {lv: 0 for lv in VALID_LEVELS}
        seen_kual_tuples: Counter = Counter()

        for row_idx, row in enumerate(ws.iter_rows(min_row=4, values_only=True), start=4):
            if not row:
                continue
            padded = list(row) + [None] * max(0, 10 - len(row))
            code_cells_empty = all(
                padded[c] is None or str(padded[c]).strip() == "" for c in range(1, 5)
            )
            level_raw = padded[8]
            level_empty = level_raw is None or str(level_raw).strip() == ""
            if code_cells_empty and level_empty:
                continue

            if level_empty:
                raise ValueError(f"Baris {row_idx}: kolom Level kosong")
            level = str(level_raw).strip()
            if level not in VALID_LEVELS:
                raise ValueError(
                    f"Baris {row_idx}: Level tidak dikenal {level!r}; harus salah satu dari {VALID_LEVELS}"
                )

            raw_row_counts_by_level[level] += 1
            is_hier = level in HIERARCHY_LEVELS

            kk = normalize_code_part(padded[1], 2)
            s = normalize_code_part(padded[2], 1, default_if_empty="0" if is_hier else None)
            c = normalize_code_part(padded[3], 1, default_if_empty="0" if is_hier else None)
            kkk = normalize_code_part(
                padded[4], 3, default_if_empty="000" if is_hier else None
            )

            if not is_hier and kkk == "000":
                raise ValueError(
                    f"Baris {row_idx}: baris KOMODITAS tidak boleh memiliki KKK=000"
                )
            if is_hier and kkk != "000":
                raise ValueError(
                    f"Baris {row_idx}: baris hierarki {level} harus memiliki KKK=000, dapat {kkk!r}"
                )

            kode_k = kk
            kode_sk = f"{kk}{s}"
            kode_kl = f"{kk}{s}{c}"
            kode_kom = f"{kk}{s}{c}{kkk}"

            nama = normalize_optional_text(padded[5])
            if nama is None:
                raise ValueError(
                    f"Baris {row_idx}: Nama Komoditas kosong untuk kode {kode_kom}"
                )

            unique_codes_by_level[level].add(kode_kom)

            if is_hier:
                if kode_kom in hierarchy:
                    raise ValueError(
                        f"Baris {row_idx}: duplikat kode hierarki {kode_kom} ({level})"
                    )
                hierarchy[kode_kom] = KomoditasRow(
                    kode_k=kode_k,
                    kode_sk=kode_sk,
                    kode_kl=kode_kl,
                    kode_kom=kode_kom,
                    nama=nama,
                    level=level,
                )
            else:
                if kode_kom not in komoditas:
                    komoditas[kode_kom] = KomoditasRow(
                        kode_k=kode_k,
                        kode_sk=kode_sk,
                        kode_kl=kode_kl,
                        kode_kom=kode_kom,
                        nama=nama,
                        level="KOMODITAS",
                    )
                elif komoditas[kode_kom].nama != nama:
                    msg = (
                        f"Baris {row_idx} kode {kode_kom} memiliki Nama Komoditas berbeda "
                        f"({nama!r} vs {komoditas[kode_kom].nama!r}); mempertahankan kemunculan pertama."
                    )
                    warnings.append(msg)
                    logger.warning(msg)

                kode_kual = normalize_optional_text(padded[6])
                nama_kual = normalize_optional_text(padded[7])
                kual_tuple = (kode_kom, kode_kual, nama_kual)
                seen_kual_tuples[kual_tuple] += 1
                if seen_kual_tuples[kual_tuple] > 1:
                    msg = (
                        f"Duplikat kualitas ke-{seen_kual_tuples[kual_tuple]} "
                        f"untuk {kual_tuple} di baris {row_idx}; tetap dimasukkan ke DB."
                    )
                    warnings.append(msg)
                    logger.warning(msg)

                kualitas.append(
                    KualitasRow(
                        kode_kom=kode_kom,
                        kode_kual=kode_kual,
                        nama_kual=nama_kual,
                    )
                )

        master_kelas_count = _count_master_kelas(wb)
    finally:
        wb.close()

    return ExcelData(
        hierarchy=hierarchy,
        komoditas=komoditas,
        kualitas=kualitas,
        unique_codes_by_level=unique_codes_by_level,
        raw_row_counts_by_level=raw_row_counts_by_level,
        master_kelas_count=master_kelas_count,
        warnings=warnings,
    )


def apply_mapping_to_komoditas(
    komoditas: Dict[str, KomoditasRow], mapping: Dict[str, dict]
) -> None:
    db_codes = set(komoditas.keys())
    map_codes = set(mapping.keys())
    if db_codes != map_codes:
        only_db = sorted(db_codes - map_codes)[:5]
        only_map = sorted(map_codes - db_codes)[:5]
        raise ValueError(
            "Himpunan kode KOMODITAS Excel tidak sama dengan kunci mapping_halaman.json. "
            f"Hanya di Excel: {len(db_codes - map_codes)} (contoh {only_db}); "
            f"Hanya di JSON: {len(map_codes - db_codes)} (contoh {only_map})"
        )

    for kode_kom, row in komoditas.items():
        entry = mapping[kode_kom]
        row.hal_lk_min, row.hal_lk_max, row.method_lk = split_page_list(
            entry.get("hal_lk"), entry.get("method_lk", "none")
        )
        row.hal_s_min, row.hal_s_max, row.method_s = split_page_list(
            entry.get("hal_s"), entry.get("method_s", "none")
        )


def build_hierarchy_tree(
    hierarchy: Dict[str, KomoditasRow],
    excel_sha256: str,
    build_utc: str,
) -> dict:
    def make_node(row: KomoditasRow, kode: str) -> dict:
        return {
            "kode": kode,
            "kode_kom": row.kode_kom,
            "nama": row.nama,
            "level": row.level,
            "hal_lk_min": row.hal_lk_min,
            "hal_lk_max": row.hal_lk_max,
            "method_lk": row.method_lk,
            "hal_s_min": row.hal_s_min,
            "hal_s_max": row.hal_s_max,
            "method_s": row.method_s,
            "children": [],
        }

    kelompok_nodes: Dict[str, dict] = {}
    subkelompok_nodes: Dict[str, dict] = {}

    ordered = sorted(hierarchy.values(), key=lambda r: (VALID_LEVELS.index(r.level), r.kode_kom))
    for row in ordered:
        if row.level == "KELOMPOK":
            kelompok_nodes[row.kode_k] = make_node(row, row.kode_k)
        elif row.level == "SUBKELOMPOK":
            parent = kelompok_nodes.get(row.kode_k)
            if parent is None:
                raise ValueError(
                    f"SUBKELOMPOK {row.kode_kom} tidak memiliki induk KELOMPOK {row.kode_k}"
                )
            node = make_node(row, row.kode_sk)
            subkelompok_nodes[row.kode_sk] = node
            parent["children"].append(node)
        elif row.level == "KELAS":
            parent = subkelompok_nodes.get(row.kode_sk)
            if parent is None:
                raise ValueError(
                    f"KELAS {row.kode_kom} tidak memiliki induk SUBKELOMPOK {row.kode_sk}"
                )
            parent["children"].append(make_node(row, row.kode_kl))

    return {
        "schema_version": "1",
        "excel_sha256": excel_sha256,
        "build_utc": build_utc,
        "items": list(kelompok_nodes.values()),
    }


def check_fts5_trigram_support(conn: sqlite3.Connection) -> None:
    try:
        conn.execute(
            "CREATE VIRTUAL TABLE temp._trigram_check USING fts5(x, tokenize='trigram')"
        )
        conn.execute("DROP TABLE temp._trigram_check")
    except sqlite3.OperationalError as exc:
        raise RuntimeError(
            f"SQLite FTS5 tokenizer 'trigram' tidak didukung (SQLite {sqlite3.sqlite_version}): {exc}"
        ) from exc


def _measure_fts_sizes_dbstat(conn: sqlite3.Connection) -> Optional[Dict[str, int]]:
    try:
        rows = conn.execute(
            """
            SELECT
              CASE
                WHEN name = 'komoditas_fts' OR name LIKE 'komoditas_fts_%' THEN 'komoditas_fts'
                WHEN name = 'kualitas_fts' OR name LIKE 'kualitas_fts_%' THEN 'kualitas_fts'
              END AS fts_name,
              COALESCE(SUM(pgsize), 0) AS total_bytes
            FROM dbstat
            WHERE name = 'komoditas_fts'
               OR name LIKE 'komoditas_fts_%'
               OR name = 'kualitas_fts'
               OR name LIKE 'kualitas_fts_%'
            GROUP BY fts_name
            """
        ).fetchall()
        sizes = {"komoditas_fts": 0, "kualitas_fts": 0}
        for name, total_bytes in rows:
            if name in sizes:
                sizes[name] = int(total_bytes)
        return sizes
    except sqlite3.OperationalError:
        return None


def create_sqlite_database(
    db_path: Path,
    excel_data: ExcelData,
    mapping: Dict[str, dict],
    excel_filename: str,
    excel_sha256: str,
    mapping_sha256: str,
    build_utc: str,
) -> Dict[str, object]:
    db_path.parent.mkdir(parents=True, exist_ok=True)
    tmp_fd, tmp_name = tempfile.mkstemp(
        dir=str(db_path.parent), prefix=".tmp_build_", suffix=".sqlite"
    )
    os.close(tmp_fd)
    tmp_path = Path(tmp_name)

    try:
        conn = sqlite3.connect(str(tmp_path))
        try:
            check_fts5_trigram_support(conn)
            conn.execute("PRAGMA foreign_keys = ON")
            conn.execute("PRAGMA user_version = 1")

            conn.executescript(
                """
                CREATE TABLE komoditas (
                  id          INTEGER PRIMARY KEY,
                  kode_k      TEXT NOT NULL,
                  kode_sk     TEXT NOT NULL,
                  kode_kl     TEXT NOT NULL,
                  kode_kom    TEXT NOT NULL UNIQUE,
                  nama        TEXT NOT NULL,
                  level       TEXT NOT NULL,
                  hal_lk_min  INTEGER,
                  hal_lk_max  INTEGER,
                  method_lk   TEXT,
                  hal_s_min   INTEGER,
                  hal_s_max   INTEGER,
                  method_s    TEXT
                );

                CREATE TABLE kualitas (
                  id           INTEGER PRIMARY KEY,
                  komoditas_id INTEGER NOT NULL REFERENCES komoditas(id),
                  kode_kual    TEXT,
                  nama_kual    TEXT
                );

                CREATE TABLE meta (
                  key   TEXT PRIMARY KEY,
                  value TEXT
                );

                CREATE INDEX idx_level_k  ON komoditas(level, kode_k);
                CREATE INDEX idx_level_sk ON komoditas(level, kode_k, kode_sk);
                CREATE INDEX idx_level_kl ON komoditas(level, kode_k, kode_sk, kode_kl);
                CREATE INDEX idx_kual_komoditas ON kualitas(komoditas_id);
                CREATE INDEX idx_kual_nama ON kualitas(nama_kual COLLATE NOCASE);
                """
            )

            all_komoditas_rows: List[KomoditasRow] = sorted(
                list(excel_data.hierarchy.values()) + list(excel_data.komoditas.values()),
                key=lambda r: (VALID_LEVELS.index(r.level), r.kode_kom),
            )
            conn.executemany(
                """
                INSERT INTO komoditas (
                  kode_k, kode_sk, kode_kl, kode_kom, nama, level,
                  hal_lk_min, hal_lk_max, method_lk,
                  hal_s_min, hal_s_max, method_s
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                [
                    (
                        r.kode_k,
                        r.kode_sk,
                        r.kode_kl,
                        r.kode_kom,
                        r.nama,
                        r.level,
                        r.hal_lk_min,
                        r.hal_lk_max,
                        r.method_lk,
                        r.hal_s_min,
                        r.hal_s_max,
                        r.method_s,
                    )
                    for r in all_komoditas_rows
                ],
            )

            kode_to_id: Dict[str, int] = dict(
                conn.execute(
                    "SELECT kode_kom, id FROM komoditas WHERE level = 'KOMODITAS'"
                ).fetchall()
            )
            conn.executemany(
                "INSERT INTO kualitas (komoditas_id, kode_kual, nama_kual) VALUES (?, ?, ?)",
                [
                    (kode_to_id[q.kode_kom], q.kode_kual, q.nama_kual)
                    for q in excel_data.kualitas
                ],
            )

            count_komoditas = conn.execute("SELECT COUNT(*) FROM komoditas").fetchone()[0]
            count_kualitas = conn.execute("SELECT COUNT(*) FROM kualitas").fetchone()[0]

            meta_items = [
                ("schema_version", "1"),
                ("excel_filename", excel_filename),
                ("excel_sha256", excel_sha256),
                ("mapping_sha256", mapping_sha256),
                ("build_utc", build_utc),
                ("count_komoditas", str(count_komoditas)),
                ("count_kualitas", str(count_kualitas)),
            ]
            conn.executemany("INSERT INTO meta (key, value) VALUES (?, ?)", meta_items)
            conn.commit()

            size_before_fts = tmp_path.stat().st_size

            conn.execute(
                """
                CREATE VIRTUAL TABLE komoditas_fts USING fts5(
                  nama,
                  kode_kom,
                  content = komoditas,
                  content_rowid = id,
                  tokenize = 'trigram'
                )
                """
            )
            conn.execute("INSERT INTO komoditas_fts(komoditas_fts) VALUES('rebuild')")
            conn.commit()
            size_after_kom_fts = tmp_path.stat().st_size

            conn.execute(
                """
                CREATE VIRTUAL TABLE kualitas_fts USING fts5(
                  nama_kual,
                  content = kualitas,
                  content_rowid = id,
                  tokenize = 'trigram'
                )
                """
            )
            conn.execute("INSERT INTO kualitas_fts(kualitas_fts) VALUES('rebuild')")
            conn.commit()
            size_after_kual_fts = tmp_path.stat().st_size

            dbstat_sizes = _measure_fts_sizes_dbstat(conn)
            if dbstat_sizes is not None:
                fts_sizes = dbstat_sizes
                size_method = "dbstat"
            else:
                fts_sizes = {
                    "komoditas_fts": max(0, size_after_kom_fts - size_before_fts),
                    "kualitas_fts": max(0, size_after_kual_fts - size_after_kom_fts),
                }
                size_method = "delta"

            validate_database(conn, excel_data, mapping)
        finally:
            conn.close()

        os.replace(tmp_path, db_path)
    except Exception:
        if tmp_path.exists():
            tmp_path.unlink(missing_ok=True)
        raise

    total_size = db_path.stat().st_size
    return {
        "db_bytes": total_size,
        "fts_bytes": fts_sizes,
        "size_method": size_method,
    }


def validate_database(
    conn: sqlite3.Connection,
    excel_data: ExcelData,
    mapping: Dict[str, dict],
) -> None:
    db_kom_codes = {
        row[0]
        for row in conn.execute(
            "SELECT kode_kom FROM komoditas WHERE level = 'KOMODITAS'"
        ).fetchall()
    }
    map_codes = set(mapping.keys())
    if db_kom_codes != map_codes:
        raise ValueError(
            f"Validasi gagal: kode KOMODITAS di DB ({len(db_kom_codes)}) != kunci mapping JSON ({len(map_codes)})"
        )

    db_level_counts = dict(
        conn.execute("SELECT level, COUNT(*) FROM komoditas GROUP BY level").fetchall()
    )
    for level in VALID_LEVELS:
        expected_unique = len(excel_data.unique_codes_by_level[level])
        actual_db = db_level_counts.get(level, 0)
        if actual_db != expected_unique:
            raise ValueError(
                f"Validasi gagal untuk level {level}: DB={actual_db} != Excel unik={expected_unique}"
            )

    kual_count_db = conn.execute("SELECT COUNT(*) FROM kualitas").fetchone()[0]
    expected_kual = excel_data.raw_row_counts_by_level["KOMODITAS"]
    if kual_count_db != expected_kual:
        raise ValueError(
            f"Validasi gagal: jumlah baris kualitas DB ({kual_count_db}) != baris KOMODITAS Excel ({expected_kual})"
        )

    integrity = conn.execute("PRAGMA integrity_check").fetchall()
    if integrity != [("ok",)]:
        raise ValueError(f"Validasi gagal: PRAGMA integrity_check = {integrity}")

    orphan_count = conn.execute(
        """
        SELECT COUNT(*)
        FROM kualitas q
        LEFT JOIN komoditas k ON q.komoditas_id = k.id
        WHERE k.id IS NULL
        """
    ).fetchone()[0]
    if orphan_count != 0:
        raise ValueError(f"Validasi gagal: ditemukan {orphan_count} baris kualitas tanpa induk")

    if (
        excel_data.master_kelas_count is not None
        and excel_data.master_kelas_count != db_level_counts.get("KELAS", 0)
    ):
        msg = (
            f"Jumlah kelas di sheet Master ({excel_data.master_kelas_count}) "
            f"berbeda dengan Lengkap ({db_level_counts.get('KELAS', 0)})"
        )
        excel_data.warnings.append(msg)
        logger.warning(msg)

    ref_checks = {
        "KOMODITAS": db_level_counts.get("KOMODITAS", 0),
        "kualitas": kual_count_db,
        "KELOMPOK": db_level_counts.get("KELOMPOK", 0),
        "SUBKELOMPOK": db_level_counts.get("SUBKELOMPOK", 0),
        "KELAS": db_level_counts.get("KELAS", 0),
    }
    for key, actual in ref_checks.items():
        if actual != REFERENCE_COUNTS[key]:
            msg = (
                f"Jumlah {key} ({actual}) berbeda dari angka acuan ({REFERENCE_COUNTS[key]})"
            )
            excel_data.warnings.append(msg)
            logger.warning(msg)


def write_json_atomic(path: Path, payload: dict) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp_fd, tmp_name = tempfile.mkstemp(
        dir=str(path.parent), prefix=".tmp_hier_", suffix=".json"
    )
    os.close(tmp_fd)
    tmp_path = Path(tmp_name)
    try:
        with open(tmp_path, "w", encoding="utf-8") as f:
            json.dump(payload, f, indent=2, ensure_ascii=False)
        os.replace(tmp_path, path)
    except Exception:
        if tmp_path.exists():
            tmp_path.unlink(missing_ok=True)
        raise


def build_pipeline(
    excel_path: Path,
    mapping_path: Path,
    out_db: Path,
    out_hierarchy: Path,
) -> Dict[str, object]:
    excel_sha256 = compute_sha256(excel_path)
    mapping_sha256 = compute_sha256(mapping_path)
    build_utc = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")

    with open(mapping_path, "r", encoding="utf-8") as f:
        mapping = json.load(f)

    excel_data = load_excel_lengkap(excel_path)
    apply_mapping_to_komoditas(excel_data.komoditas, mapping)
    compute_derived_ranges(excel_data.hierarchy, excel_data.komoditas)

    size_info = create_sqlite_database(
        db_path=out_db,
        excel_data=excel_data,
        mapping=mapping,
        excel_filename=excel_path.name,
        excel_sha256=excel_sha256,
        mapping_sha256=mapping_sha256,
        build_utc=build_utc,
    )

    hierarchy_tree = build_hierarchy_tree(
        excel_data.hierarchy,
        excel_sha256=excel_sha256,
        build_utc=build_utc,
    )
    write_json_atomic(out_hierarchy, hierarchy_tree)

    db_bytes = int(size_info["db_bytes"])
    if db_bytes > TEN_MB_BYTES:
        fts_bytes = size_info["fts_bytes"]
        msg = (
            f"Ukuran DB ({db_bytes / (1024 * 1024):.2f} MB) melebihi target 10 MB "
            f"(komoditas_fts={fts_bytes['komoditas_fts']} B, kualitas_fts={fts_bytes['kualitas_fts']} B). "
            "Laporkan ke Planner untuk keputusan optimasi (detail=column/columnsize=0)."
        )
        excel_data.warnings.append(msg)
        logger.warning(msg)

    return {
        "out_db": str(out_db),
        "out_hierarchy": str(out_hierarchy),
        "db_bytes": db_bytes,
        "fts_bytes": size_info["fts_bytes"],
        "size_method": size_info["size_method"],
        "counts": {
            "KELOMPOK": len(excel_data.unique_codes_by_level["KELOMPOK"]),
            "SUBKELOMPOK": len(excel_data.unique_codes_by_level["SUBKELOMPOK"]),
            "KELAS": len(excel_data.unique_codes_by_level["KELAS"]),
            "KOMODITAS": len(excel_data.unique_codes_by_level["KOMODITAS"]),
            "kualitas": len(excel_data.kualitas),
        },
        "warnings": excel_data.warnings,
    }


def main() -> None:
    logging.basicConfig(level=logging.INFO, format="%(levelname)s: %(message)s")
    parser = argparse.ArgumentParser(
        description="Build public/data/master-komoditas.sqlite dan public/data/hierarchy.json dari Master Excel & mapping_halaman.json"
    )
    parser.add_argument("--excel", type=Path, default=DEFAULT_EXCEL)
    parser.add_argument("--mapping", type=Path, default=DEFAULT_MAPPING)
    parser.add_argument("--out-db", type=Path, default=DEFAULT_OUT_DB)
    parser.add_argument("--out-hierarchy", type=Path, default=DEFAULT_OUT_HIERARCHY)
    args = parser.parse_args()

    result = build_pipeline(
        excel_path=args.excel,
        mapping_path=args.mapping,
        out_db=args.out_db,
        out_hierarchy=args.out_hierarchy,
    )

    counts = result["counts"]
    db_bytes = result["db_bytes"]
    fts_bytes = result["fts_bytes"]
    print(f"[DONE] SQLite DB: {result['out_db']}")
    print(f"  Hierarchy JSON: {result['out_hierarchy']}")
    print(
        f"  Counts: KELOMPOK={counts['KELOMPOK']}, SUBKELOMPOK={counts['SUBKELOMPOK']}, "
        f"KELAS={counts['KELAS']}, KOMODITAS={counts['KOMODITAS']}, kualitas={counts['kualitas']}"
    )
    print(
        f"  Ukuran DB: {db_bytes:,} bytes ({db_bytes / (1024 * 1024):.2f} MB) [metode FTS: {result['size_method']}]"
    )
    print(
        f"  Ukuran FTS: komoditas_fts={fts_bytes['komoditas_fts']:,} bytes "
        f"({fts_bytes['komoditas_fts'] / (1024 * 1024):.2f} MB), "
        f"kualitas_fts={fts_bytes['kualitas_fts']:,} bytes "
        f"({fts_bytes['kualitas_fts'] / (1024 * 1024):.2f} MB)"
    )
    print(f"  Warnings: {len(result['warnings'])}")


if __name__ == "__main__":
    main()
