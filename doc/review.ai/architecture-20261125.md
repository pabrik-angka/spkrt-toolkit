## Review Kritis `.memory/architecture.md` (Perspektif Sistem Analis)

Secara keseluruhan, `.memory/architecture.md` sudah memberikan fondasi yang jelas untuk arah **PWA static (Zero Build)** di GitHub Pages, pemisahan *hybrid loading* (`hierarchy.json` vs `master-komoditas.sqlite`), serta skema SQLite awal dengan `FTS5` trigram. Namun, ditinjau dari kesiapan implementasi dan konsistensi antar-dokumen, ada beberapa celah arsitektural yang perlu diperjelas dan diperketat:

---

### 1. Ambiguitas Skema & Granularitas Tabel `komoditas`

* **Hierarki + Komoditas dalam satu tabel (`12 + 46 + 131 + 3.213 = 3.402` baris)**: Menggabungkan level `KELOMPOK`, `SUBKELOMPOK`, `KELAS`, dan `KOMODITAS` dalam tabel `komoditas` memang memudahkan *drill-down* dan *derived range*, tetapi berpotensi menimbulkan ambiguitas pada query pencarian umum (apakah hasil pencarian bebas harus mengembalikan baris `KELAS`/`SUBKELOMPOK` atau hanya `KOMODITAS`?) serta `kode_kom` yang dipadatkan nol (`KK00000`, `KKS0000`, `KKSC000`) perlu didefinisikan secara tegas agar tidak bentrok dengan kode komoditas 7-digit aktual.
* **Relasi `kualitas` vs `komoditas**`: Kolom `komoditas_id` mereferensikan `komoditas(id)`, sementara komentar menyatakan tabel `kualitas` hanya untuk level `KOMODITAS` (`40.998` baris). Perlu ditegaskan validasi/aturan saat build SQLite bahwa `kualitas` tidak pernah menunjuk ke baris `KELOMPOK`/`SUBKELOMPOK`/`KELAS`.
* **Aturan `hal_*_min`/`max` pada `derived` vs `fallback_kelas**`: Aturan perhitungan rentang untuk `KELAS`, `SUBKELOMPOK`, dan `KELOMPOK` sudah cukup rinci, namun perlu diperjelas bagaimana perilaku jika seluruh anak di bawah suatu `KELAS` memiliki halaman kosong (`NULL` / `none`)—apakah `hal_*_min` dan `hal_*_max` menjadi `NULL` dengan `method = 'none'` atau `'derived'`?

---

### 2. Ketidakkonsistenan & Celah pada Alur Data, Sync, dan Offline Storage

* **Inkonsistensi storage (`IndexedDB / Cache API / OPFS`)**: Pada **Gambaran Umum** disebut *IndexedDB / Cache API / OPFS*, pada **DB Engine** disebut *OPFS atau in-memory*, pada **Sync Manager** disebut *IndexedDB / Cache API*, sedangkan pada diagram **Alur Data** hanya muncul *IndexedDB / Cache API* dan *Service Worker* (tanpa jalur eksplisit ke OPFS atau *lazy load* `master-komoditas.sqlite` ke DB Engine). Ini perlu diselaraskan agar tidak membingungkan implementor `js/db.js`, `js/sync.js`, dan `sw.js`.
* **Mekanisme cek versi & *rollback*/*fail-safe***: Dokumen menyebut `excel_sha256` di tabel `meta` dipakai oleh Sync Manager untuk menentukan versi data, serta `PRAGMA user_version = 1` / `schema_version`. Belum dijelaskan bagaimana alur jika unduhan `master-komoditas.sqlite` atau `rule .json` gagal di tengah jalan, atau jika `schema_version` baru tidak kompatibel dengan klien lama (apakah klien memaksa unduh ulang DB dan mengosongkan cache lama?).
* **Rule Engine & Validasi Kuesioner**: Komponen `pages/validate/`, `js/rules.js`, dan `data/rules/` masih sangat umum. Belum ada kontrak struktur minimal rule `.json` (misalnya jenis aturan, target field, tingkat keparahan error/warning, serta mekanisme *versioning* / kompatibilitas mundur yang disebut di Batasan Teknis #6).

---

### 3. Risiko Operasional & Dependensi Eksternal pada Lingkungan "Zero Build"

* **Ketergantungan CDN pihak ketiga pada aplikasi *offline-first***: DaisyUI/Tailwind CSS, `@sqlite.org/sqlite-wasm`, dan `Tesseract.js` / `ZXing-js` dimuat dari CDN/ESM. Jika pengguna membuka aplikasi untuk pertama kali di jaringan terbatas/terblokir, atau jika CDN mengubah/menghapus versi tanpa *pinned version* / *integrity check*, aplikasi bisa gagal inisialisasi. Selain itu, penggunaan **OPFS** di `@sqlite.org/sqlite-wasm` umumnya menuntut header HTTP tertentu (seperti `Cross-Origin-Opener-Policy` dan `Cross-Origin-Embedder-Policy`) atau konfigurasi worker yang sesuai—hal ini perlu diverifikasi pada target hosting GitHub Pages.
* **Batas tanggung jawab "Planner saja" vs pipeline build**: Batasan Teknis #5 menyatakan data master hanya diperbarui oleh Planner melalui proses konversi Excel → DB, sementara tabel komponen mencantumkan `tools/` / `scripts/` sebagai pipeline offline. Perlu diperjelas alur artefak hasil build (`data/master-komoditas.sqlite`, `data/hierarchy.json`, `data/mapping_halaman.json`) di repo/release agar tidak menimbulkan konflik ukuran file atau *drift* antara `mapping_halaman.json` dan SQLite.

---

### Ringkasan Rekomendasi Perbaikan Prioritas

1. **Selaraskan diagram Alur Data & lapisan storage** (`hierarchy.json` vs `master-komoditas.sqlite` via OPFS/Cache API/IndexedDB + Service Worker).
2. **Pertegas edge case skema SQLite** (`kode_kom` hierarki vs komoditas, `NULL` saat semua anak `none`, dan integritas `kualitas` hanya pada level `KOMODITAS`).
3. **Tambahkan spesifikasi ringkas pembaruan versi & kompatibilitas rule `.json**` serta catatan teknis kompatibilitas OPFS/CDN di GitHub Pages.

Dari tiga area di atas, bagian mana yang ingin Anda perjelas atau perbarui terlebih dahulu di `.memory/architecture.md`?