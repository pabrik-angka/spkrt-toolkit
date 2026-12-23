"""Buat DB spike B (LEBIH BESAR dari A) dan B' (LEBIH KECIL dari A) dari SALINAN public/data/master-komoditas.sqlite.

Dipakai oleh tests/browser/spike_db.html (T-006) lewat runner `node tools/webcheck.mjs`.
Output ke .spike-data/ (tidak di-stage):
  B.sqlite, Bp.sqlite, manifest.json
Aslinya tidak diubah (hash sebelum/sesudah dicetak dan dibandingkan).

Bisa dijalankan dari folder mana pun (cwd dipindah ke root repo):
  C:\\DevTools\\WinPython\\python\\python.exe -B tools/build_spike_dbs.py
"""
import hashlib
import json
import os
import random
import shutil
import sqlite3
import sys
from datetime import datetime, timezone
from pathlib import Path

SRC = os.path.join("public", "data", "master-komoditas.sqlite")
OUT = ".spike-data"
TERM_B = "qwertyzbeta"
TERM_BP = "plokmijngamma"


def sha256_file(path):
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def read_meta(path):
    con = sqlite3.connect("file:" + path.replace("\\", "/") + "?mode=ro", uri=True)
    try:
        return dict(con.execute("SELECT key, value FROM meta"))
    finally:
        con.close()


def rebuild_and_pack(con):
    con.execute("INSERT INTO komoditas_fts(komoditas_fts) VALUES('rebuild')")
    con.execute("INSERT INTO kualitas_fts(kualitas_fts) VALUES('rebuild')")
    con.commit()
    con.execute("VACUUM")


def set_meta(con, label):
    n_kom = con.execute("SELECT COUNT(*) FROM komoditas").fetchone()[0]
    n_kual = con.execute("SELECT COUNT(*) FROM kualitas").fetchone()[0]
    upd = {
        "excel_filename": f"SPIKE-{label}.xlsx",
        "excel_sha256": hashlib.sha256(f"spike-{label}".encode()).hexdigest(),
        "build_utc": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "count_komoditas": str(n_kom),
        "count_kualitas": str(n_kual),
    }
    for k, v in upd.items():
        con.execute("UPDATE meta SET value = ? WHERE key = ?", (v, k))
    con.commit()


def verify(path, term):
    con = sqlite3.connect(path)
    try:
        qc = con.execute("PRAGMA quick_check").fetchall()
        assert qc == [("ok",)], f"quick_check {path}: {qc}"
        hit = con.execute(
            "SELECT COUNT(*) FROM komoditas_fts WHERE komoditas_fts MATCH ?", (f'"{term}"',)
        ).fetchone()[0]
        assert hit > 0, f"istilah {term} tidak ditemukan di {path}"
        beras = con.execute(
            "SELECT COUNT(*) FROM komoditas_fts WHERE komoditas_fts MATCH ?", ('"beras"',)
        ).fetchone()[0]
        assert beras > 0, f"'beras' tidak ditemukan di {path}"
        return hit
    finally:
        con.close()


def main():
    os.chdir(Path(__file__).resolve().parent.parent)
    os.makedirs(OUT, exist_ok=True)
    sha_before = sha256_file(SRC)
    size_a = os.path.getsize(SRC)
    meta_a = read_meta(SRC)

    path_b = os.path.join(OUT, "B.sqlite")
    path_bp = os.path.join(OUT, "Bp.sqlite")
    rng = random.Random(42)
    words = ["segar", "kering", "premium", "kelas", "mutu", "super", "biasa", "lokal",
             "impor", "curah", "kemasan", "organik", "pilihan", "standar", "halus", "kasar"]

    # --- B: LEBIH BESAR dari A ---
    shutil.copyfile(SRC, path_b)
    con = sqlite3.connect(path_b)
    clash = con.execute("SELECT COUNT(*) FROM komoditas WHERE kode_kom LIKE 'ZB%'").fetchone()[0]
    assert clash == 0, "prefix ZB bentrok dengan data asli"
    con.executemany(
        "INSERT INTO komoditas(kode_k, kode_sk, kode_kl, kode_kom, nama, level) "
        "VALUES('ZB','ZB','ZB',?,?,'KOMODITAS')",
        [(f"ZB{i:05d}", f"{TERM_B} komoditas uji {i}") for i in range(1200)],
    )
    ids = [r[0] for r in con.execute("SELECT id FROM komoditas WHERE kode_kom LIKE 'ZB%' ORDER BY kode_kom")]
    rows = []
    for kid in ids:
        for j in range(15):
            pad = " ".join(rng.choice(words) for _ in range(6))
            rows.append((kid, f"QZ{j:03d}", f"kualitas uji {TERM_B} {kid}-{j} {pad}"))
    con.executemany("INSERT INTO kualitas(komoditas_id, kode_kual, nama_kual) VALUES(?,?,?)", rows)
    con.commit()
    set_meta(con, "B")
    rebuild_and_pack(con)
    con.close()

    # --- B': LEBIH KECIL dari A ---
    shutil.copyfile(SRC, path_bp)
    con = sqlite3.connect(path_bp)
    clash = con.execute("SELECT COUNT(*) FROM komoditas WHERE kode_kom LIKE 'ZP%'").fetchone()[0]
    assert clash == 0, "prefix ZP bentrok dengan data asli"
    con.execute("DELETE FROM kualitas WHERE id % 2 = 0")
    con.executemany(
        "INSERT INTO komoditas(kode_k, kode_sk, kode_kl, kode_kom, nama, level) "
        "VALUES('ZP','ZP','ZP',?,?,'KOMODITAS')",
        [(f"ZP{i:05d}", f"{TERM_BP} komoditas uji {i}") for i in range(40)],
    )
    for kid, in list(con.execute("SELECT id FROM komoditas WHERE kode_kom LIKE 'ZP%'")):
        con.execute(
            "INSERT INTO kualitas(komoditas_id, kode_kual, nama_kual) VALUES(?,?,?)",
            (kid, "QP001", f"kualitas uji {TERM_BP} {kid}"),
        )
    con.commit()
    set_meta(con, "Bp")
    rebuild_and_pack(con)
    con.close()

    # --- verifikasi ---
    hit_b = verify(path_b, TERM_B)
    hit_bp = verify(path_bp, TERM_BP)
    size_b = os.path.getsize(path_b)
    size_bp = os.path.getsize(path_bp)
    meta_b, meta_bp = read_meta(path_b), read_meta(path_bp)
    sha_after = sha256_file(SRC)

    manifest = {
        "A": {"url": "/data/master-komoditas.sqlite", "size": size_a, "excel_sha256": meta_a["excel_sha256"],
              "count_komoditas": meta_a["count_komoditas"], "term": None},
        "B": {"url": "/.spike-data/B.sqlite", "size": size_b, "excel_sha256": meta_b["excel_sha256"],
              "count_komoditas": meta_b["count_komoditas"], "term": TERM_B},
        "Bp": {"url": "/.spike-data/Bp.sqlite", "size": size_bp, "excel_sha256": meta_bp["excel_sha256"],
               "count_komoditas": meta_bp["count_komoditas"], "term": TERM_BP},
    }
    with open(os.path.join(OUT, "manifest.json"), "w", encoding="utf-8") as f:
        json.dump(manifest, f, indent=2)

    print(f"A  size={size_a} excel_sha256={meta_a['excel_sha256']}")
    print(f"B  size={size_b} excel_sha256={meta_b['excel_sha256']} count_komoditas={meta_b['count_komoditas']} fts_hit({TERM_B})={hit_b}")
    print(f"Bp size={size_bp} excel_sha256={meta_bp['excel_sha256']} count_komoditas={meta_bp['count_komoditas']} fts_hit({TERM_BP})={hit_bp}")
    print(f"urutan ukuran: B > A > Bp = {size_b > size_a > size_bp}")
    print(f"A tidak berubah (sha256 file): {sha_before == sha_after}  {sha_after}")
    ok = size_b > size_a > size_bp and sha_before == sha_after
    sys.exit(0 if ok else 1)


if __name__ == "__main__":
    main()
