"""
tools/audit_master.py
Audit independen coverage & integrity data master (T-004, D-011 s/d D-013).

Sengaja TIDAK mengimpor build_sqlite atau parse_mapping_halaman. File sumber
hanya dibaca; pemeriksaan yang butuh menulis dijalankan pada salinan DB.
Laporan: doc/review.ai/audit_T-004.md. Exit code 1 jika ada kegagalan.
"""

import argparse
import hashlib
import json
import random
import shutil
import sqlite3
import statistics
import sys
import tempfile
import unicodedata
from collections import Counter
from pathlib import Path

import openpyxl

BASE = Path(__file__).resolve().parents[1]
DEFAULT_EXCEL = (
    BASE / "doc" / "04. Masterkode"
    / "Buku 5 Master Komoditas Kualitas SPKRT 2027_revisi Innas_16102026_3571_oke.xlsx"
)
HIERARCHY_LEVELS = ("KELOMPOK", "SUBKELOMPOK", "KELAS")
KNOWN_CODE = "1191031"
SEED = 2027
SIDES = (("lk", "LK", 2), ("s", "S", 1))  # (kunci, label, jarak halaman berdekatan)
PAGE_FIELDS = ("hal_lk_min", "hal_lk_max", "method_lk", "hal_s_min", "hal_s_max", "method_s")
SAMPLE_PREFIXES = ("| LK-E-", "| LK-F-", "| S-E-", "| S-F-")


def sha256(path):
    return hashlib.sha256(Path(path).read_bytes()).hexdigest()


def text_or_none(value):
    if value is None:
        return None
    if isinstance(value, float) and value.is_integer():
        value = int(value)
    return str(value).strip() or None


def code_part(value, width, hierarchy):
    text = text_or_none(value)
    if text is None and hierarchy:
        text = "0"
    if text is None or not text.isdigit() or len(text) > width:
        raise ValueError(f"komponen kode tidak valid: {value!r}")
    return text.zfill(width)


def read_excel(path):
    """Kembalikan (kode -> (nama, level), Counter kualitas, nama lain per kode)."""
    codes, quals, other_names = {}, Counter(), {}
    wb = openpyxl.load_workbook(path, read_only=True, data_only=True)
    try:
        for number, row in enumerate(wb["Lengkap"].iter_rows(min_row=4, values_only=True), 4):
            cells = list(row) + [None] * max(0, 10 - len(row))
            level = text_or_none(cells[8])
            if level is None and all(text_or_none(c) is None for c in cells[1:5]):
                continue
            if level not in HIERARCHY_LEVELS + ("KOMODITAS",):
                raise ValueError(f"baris {number}: Level tidak dikenal {level!r}")
            hier = level != "KOMODITAS"
            code = "".join(
                code_part(cells[i], width, hier)
                for i, width in ((1, 2), (2, 1), (3, 1), (4, 3))
            )
            name = text_or_none(cells[5])
            first = codes.setdefault(code, (name, level))
            if first != (name, level):
                other_names.setdefault(code, []).append((number, name, level))
            if not hier:
                quals[(code, text_or_none(cells[6]), text_or_none(cells[7]))] += 1
    finally:
        wb.close()
    return codes, quals, other_names


def expected_pages(pages, method):
    if not pages or method == "none":
        return (None, None, "none")
    return (min(pages), max(pages), method)


def read_db(conn):
    conn.row_factory = sqlite3.Row
    komoditas = {r["kode_kom"]: dict(r) for r in conn.execute("SELECT * FROM komoditas")}
    quals = Counter(
        (r[0], r[1], r[2])
        for r in conn.execute(
            "SELECT k.kode_kom, q.kode_kual, q.nama_kual "
            "FROM kualitas q JOIN komoditas k ON k.id = q.komoditas_id"
        )
    )
    meta = dict(conn.execute("SELECT key, value FROM meta").fetchall())
    conn.row_factory = None
    return komoditas, quals, meta


def compare_content(excel_codes, excel_quals, db_rows, db_quals):
    failures = []
    for code in sorted(set(excel_codes) | set(db_rows)):
        want = excel_codes.get(code)
        row = db_rows.get(code)
        got = (row["nama"], row["level"]) if row else None
        if want != got:
            failures.append(f"komoditas {code}: Excel={want} DB={got}")
    for label, diff in (("hilang di DB", excel_quals - db_quals), ("lebih di DB", db_quals - excel_quals)):
        for key, count in sorted(diff.items(), key=repr):
            failures.append(f"kualitas {label} x{count}: {key}")
    return failures


def compare_pages(mapping, db_rows):
    failures = []
    db_codes = {c for c, r in db_rows.items() if r["level"] == "KOMODITAS"}
    for code in sorted(db_codes ^ set(mapping)):
        failures.append(f"kode {code} hanya ada di {'DB' if code in db_codes else 'mapping'}")
    for code in sorted(db_codes & set(mapping)):
        entry, row = mapping[code], db_rows[code]
        for side, label, _ in SIDES:
            want = expected_pages(entry.get(f"hal_{side}"), entry.get(f"method_{side}", "none"))
            got = (row[f"hal_{side}_min"], row[f"hal_{side}_max"], row[f"method_{side}"])
            if want != got:
                failures.append(f"halaman {label} {code}: mapping={want} DB={got}")
    return failures


def compare_hierarchy(tree, db_rows, excel_hash):
    failures, seen = [], Counter()
    if tree.get("excel_sha256") != excel_hash:
        failures.append("hierarchy.json: excel_sha256 tidak cocok")
    widths = {"KELOMPOK": 2, "SUBKELOMPOK": 3, "KELAS": 4}

    def walk(nodes, depth, parent):
        for node in nodes:
            code = node.get("kode_kom")
            seen[code] += 1
            row = db_rows.get(code)
            if row is None or depth >= len(HIERARCHY_LEVELS) or row["level"] != HIERARCHY_LEVELS[depth]:
                failures.append(f"hierarchy.json: node {code} tidak ada di DB atau salah level")
                continue
            kode = code[: widths[row["level"]]]
            for field in ("nama", "level") + PAGE_FIELDS:
                if node.get(field) != row[field]:
                    failures.append(f"hierarchy.json {code}.{field}: {node.get(field)!r} != {row[field]!r}")
            if node.get("kode") != kode or not kode.startswith(parent):
                failures.append(f"hierarchy.json {code}: kode atau induk salah")
            walk(node.get("children", []), depth + 1, kode)

    walk(tree.get("items", []), 0, "")
    expected = {c for c, r in db_rows.items() if r["level"] in HIERARCHY_LEVELS}
    for code in sorted(expected - set(seen)):
        failures.append(f"hierarchy.json: {code} hilang")
    failures += [f"hierarchy.json: {c} ganda" for c, n in seen.items() if n > 1]
    return failures


def check_meta(meta, excel_hash, mapping_hash, db_rows, db_quals):
    expected = {
        "excel_sha256": excel_hash,
        "mapping_sha256": mapping_hash,
        "count_komoditas": str(len(db_rows)),
        "count_kualitas": str(sum(db_quals.values())),
    }
    return [f"meta.{k}: {meta.get(k)!r} != {v!r}" for k, v in expected.items() if meta.get(k) != v]


def check_integrity(conn):
    """Harus dipanggil pada salinan DB: perintah FTS5 berbentuk INSERT."""
    failures = []
    result = conn.execute("PRAGMA integrity_check").fetchall()
    if result != [("ok",)]:
        failures.append(f"integrity_check: {result[:5]}")
    orphans = conn.execute("PRAGMA foreign_key_check").fetchall()
    if orphans:
        failures.append(f"foreign_key_check: {len(orphans)} pelanggaran")
    for table in ("komoditas_fts", "kualitas_fts"):
        try:
            conn.execute(f"INSERT INTO {table}({table}, rank) VALUES('integrity-check', 1)")
        except sqlite3.DatabaseError as exc:
            failures.append(f"FTS integrity-check {table}: {exc}")
    return failures


def has_broken_chars(text):
    return any(ch == "\ufffd" or unicodedata.category(ch) == "Cc" for ch in text or "")


def phrase(column, term):
    return f'{column} : "' + term.replace('"', '""') + '"'


def check_search(conn, seed=SEED):
    """Uji bahwa index menemukan data yang diambil dari DB sendiri (D-013 butir 3)."""
    rng, failures, counts = random.Random(seed), [], {}

    def pick(rows, n):
        return rng.sample(rows, min(n, len(rows)))

    items = conn.execute(
        "SELECT id, kode_kom, nama FROM komoditas WHERE level = 'KOMODITAS' ORDER BY kode_kom"
    ).fetchall()
    chosen = pick(items, 30)
    counts["komoditas"] = len(chosen)
    for row_id, code, name in chosen:
        for column, term in (("nama", name), ("kode_kom", code)):
            if len(term) < 3:
                continue
            hit = conn.execute(
                "SELECT 1 FROM komoditas_fts WHERE komoditas_fts MATCH ? AND rowid = ?",
                (phrase(column, term), row_id),
            ).fetchone()
            if not hit:
                failures.append(f"pencarian {column} tidak menemukan {code}: {term!r}")

    quals = conn.execute(
        "SELECT MIN(id), nama_kual FROM kualitas WHERE nama_kual IS NOT NULL "
        "GROUP BY nama_kual ORDER BY nama_kual"
    ).fetchall()
    quals = [q for q in quals if not has_broken_chars(q[1])]
    long_terms = pick([q for q in quals if len(q[1]) >= 3], 20)
    short_terms = pick([q for q in quals if len(q[1]) < 3], 10)
    counts["kualitas"], counts["kualitas_pendek"] = len(long_terms), len(short_terms)
    for row_id, term in long_terms:
        hit = conn.execute(
            "SELECT 1 FROM kualitas_fts WHERE kualitas_fts MATCH ? AND rowid = ?",
            (phrase("nama_kual", term), row_id),
        ).fetchone()
        if not hit:
            failures.append(f"pencarian kualitas_fts tidak menemukan {term!r}")
    for row_id, term in short_terms:
        found = conn.execute(
            "SELECT id FROM kualitas WHERE nama_kual LIKE ?", (term + "%",)
        ).fetchall()
        if (row_id,) not in found:
            failures.append(f"pencarian LIKE tidak menemukan {term!r}")
    return failures, counts


def method_counts(mapping, side):
    return Counter(e.get(f"method_{side}", "none") for e in mapping.values())


def no_page_codes(mapping):
    return sorted(c for c, e in mapping.items() if not e.get("hal_lk") and not e.get("hal_s"))


def fallback_widths(mapping, side):
    return sorted(
        (max(e[f"hal_{side}"]) - min(e[f"hal_{side}"]), code)
        for code, e in mapping.items()
        if e.get(f"method_{side}") == "fallback_kelas" and e.get(f"hal_{side}")
    )


def unrepresentable(mapping, side, step):
    """Kode exact yang daftar halamannya tidak bisa diwakili min/max."""
    result = []
    for code in sorted(mapping):
        pages = sorted(mapping[code].get(f"hal_{side}") or [])
        if mapping[code].get(f"method_{side}") != "exact":
            continue
        if len(pages) > 2 or (len(pages) == 2 and pages[1] - pages[0] != step):
            result.append((code, pages))
    return result


def draw_samples(mapping, seed=SEED):
    samples = {}
    for side, label, _ in SIDES:
        for method, tag, size in (("exact", "E", 20), ("fallback_kelas", "F", 10)):
            codes = sorted(c for c, e in mapping.items() if e.get(f"method_{side}") == method)
            rng = random.Random(f"{seed}-{side}-{method}")
            samples[f"{label}-{tag}"] = (side, sorted(rng.sample(codes, min(size, len(codes)))))
    return samples


def has_manual_results(report_text):
    return any(
        line.startswith(SAMPLE_PREFIXES) and line.rstrip().rstrip("|").rsplit("|", 1)[-1].strip()
        for line in report_text.splitlines()
    )


def cell(value):
    return str(value).replace("|", "\\|").replace("\n", " ")


def render_report(result, mapping, db_rows):
    out = ["# Audit T-004: coverage dan integrity data master", ""]
    failures = result["failures"]
    out.append(f"Hasil otomatis: **{'GAGAL' if failures else 'LULUS'}** ({len(failures)} kegagalan). "
               "Sampel halaman manual belum termasuk.")
    out += ["", "## Kegagalan", ""] + ([f"- {cell(f)}" for f in failures[:200]] or ["- Tidak ada"])
    out += ["", "## Temuan diketahui dan peringatan", ""]
    out += [f"- {cell(w)}" for w in result["warnings"]] or ["- Tidak ada"]
    out += ["", "## Coverage halaman", "", "| Kuesioner | exact | fallback_kelas | none |", "|---|---|---|---|"]
    for side, label, _ in SIDES:
        c = method_counts(mapping, side)
        out.append(f"| {label} | {c['exact']} | {c['fallback_kelas']} | {c['none']} |")
    missing = no_page_codes(mapping)
    out += ["", f"### Tanpa halaman di kedua kuesioner: {len(missing)}", ""]
    out += [f"- `{c}` {cell(db_rows.get(c, {}).get('nama', '?'))}" for c in missing]

    for side, label, step in SIDES:
        widths = fallback_widths(mapping, side)
        out += ["", f"## Lebar rentang fallback_kelas {label}", ""]
        if widths:
            values = [w for w, _ in widths]
            out.append(f"Minimum {values[0]}, median {statistics.median(values)}, maksimum {values[-1]}.")
            out += ["", "| Lebar | Jumlah |", "|---|---|"]
            out += [f"| {w} | {n} |" for w, n in sorted(Counter(values).items())]
            out += ["", "10 rentang terlebar:", ""]
            out += [f"- `{c}` lebar {w}: {mapping[c][f'hal_{side}']}" for w, c in widths[::-1][:10]]
        else:
            out.append("Tidak ada.")
        multi = unrepresentable(mapping, side, step)
        out += ["", f"### Halaman exact {label} yang tidak terwakili min/max: {len(multi)}", ""]
        out += [f"- `{c}`: {p}" for c, p in multi]

    out += ["", "## Uji pencarian", "", f"Jumlah istilah diuji: {result['search_counts']}.",
            "Hanya membuktikan index menemukan data, bukan mutu hasil kata kunci pengguna."]
    out += [
        "", "## Sampel halaman (cek manual)", "",
        "Nomor halaman = nomor halaman PDF (sama dengan cetak). LK: kode dicetak di halaman genap "
        "(spread genap-ganjil). S: 1 halaman per nomor.",
        "`E` (exact): lulus jika kode ada di SEMUA halaman dalam daftar. "
        "`F` (fallback_kelas): lulus jika bagian kelasnya ada dalam rentang.",
        "Isi kolom terakhir dengan `OK` atau `SALAH` beserta catatan.", "",
        "| ID | Kode | Nama | Halaman (daftar mapping) | DB min-max | Lebar | Hasil cek |",
        "|---|---|---|---|---|---|---|",
    ]
    for prefix, (side, codes) in result["samples"].items():
        for number, code in enumerate(codes, 1):
            row = db_rows.get(code, {})
            lo, hi = row.get(f"hal_{side}_min"), row.get(f"hal_{side}_max")
            width = hi - lo if lo is not None and hi is not None else "-"
            out.append(
                f"| {prefix}-{number:02d} | {code} | {cell(row.get('nama', '?'))} | "
                f"{mapping[code][f'hal_{side}']} | {lo}-{hi} | {width} |  |"
            )
    return "\n".join(out) + "\n"


def audit(excel, mapping_path, db, hierarchy):
    excel_codes, excel_quals, other_names = read_excel(excel)
    mapping = json.loads(Path(mapping_path).read_text(encoding="utf-8"))
    tree = json.loads(Path(hierarchy).read_text(encoding="utf-8"))
    excel_hash, mapping_hash = sha256(excel), sha256(mapping_path)

    with tempfile.TemporaryDirectory() as tmp:
        copy = Path(tmp) / "audit.sqlite"
        shutil.copyfile(db, copy)
        conn = sqlite3.connect(str(copy))
        try:
            db_rows, db_quals, meta = read_db(conn)
            failures = compare_content(excel_codes, excel_quals, db_rows, db_quals)
            failures += compare_pages(mapping, db_rows)
            failures += compare_hierarchy(tree, db_rows, excel_hash)
            failures += check_meta(meta, excel_hash, mapping_hash, db_rows, db_quals)
            failures += check_integrity(conn)
            search_failures, search_counts = check_search(conn)
            failures += search_failures
        finally:
            conn.close()

    warnings = []
    for code, entries in sorted(other_names.items()):
        message = f"kode {code} punya nama/level lain di Excel (baris, nama, level): {entries}"
        if code == KNOWN_CODE:
            kual = sorted((k for k in excel_quals if k[0] == code), key=repr)
            warnings.append(f"DIKETAHUI (D-011): {message}. Kualitas yang menempel: {kual!r}")
        else:
            # Kode hierarki ganda adalah kegagalan; nama beda lain hanya dilaporkan.
            if excel_codes[code][1] in HIERARCHY_LEVELS:
                failures.append(f"kode hierarki ganda: {message}")
            warnings.append(f"BARU, belum diketahui: {message}")
    for key in sorted((k for k in excel_quals if has_broken_chars(k[2])), key=repr):
        warnings.append(f"nama kualitas berkarakter rusak: {key!r}")

    result = {
        "failures": failures,
        "warnings": warnings,
        "search_counts": search_counts,
        "samples": draw_samples(mapping),
    }
    return result, mapping, db_rows


def run(excel, mapping_path, db, hierarchy, report, overwrite=False):
    report = Path(report)
    if report.exists() and not overwrite and has_manual_results(report.read_text(encoding="utf-8-sig")):
        raise RuntimeError(f"{report} sudah berisi hasil cek manual; pakai --overwrite untuk menimpa.")
    result, mapping, db_rows = audit(excel, mapping_path, db, hierarchy)
    report.parent.mkdir(parents=True, exist_ok=True)
    report.write_text(render_report(result, mapping, db_rows), encoding="utf-8")
    return result


def main():
    parser = argparse.ArgumentParser(description="Audit data master (T-004)")
    parser.add_argument("--excel", type=Path, default=DEFAULT_EXCEL)
    parser.add_argument("--mapping", type=Path, default=BASE / "data" / "mapping_halaman.json")
    parser.add_argument("--db", type=Path, default=BASE / "public" / "data" / "master-komoditas.sqlite")
    parser.add_argument("--hierarchy", type=Path, default=BASE / "public" / "data" / "hierarchy.json")
    parser.add_argument("--report", type=Path, default=BASE / "doc" / "review.ai" / "audit_T-004.md")
    parser.add_argument("--overwrite", action="store_true")
    args = parser.parse_args()
    try:
        result = run(args.excel, args.mapping, args.db, args.hierarchy, args.report, args.overwrite)
    except RuntimeError as exc:
        print(f"[BATAL] {exc}")
        return 2
    print(f"[AUDIT] kegagalan={len(result['failures'])} peringatan={len(result['warnings'])}")
    for failure in result["failures"][:20]:
        print("  GAGAL:", ascii(failure))
    print(f"  Laporan: {args.report}")
    return 1 if result["failures"] else 0


if __name__ == "__main__":
    sys.exit(main())
