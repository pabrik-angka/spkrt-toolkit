Untuk setup **multi-agent** di proyek Anda (menggunakan alur estafet via `.memory/` dan pembagian peran **Planner / Architect**, **Coder / Builder**, dan **Reviewer**, plus jalur **Debugger** saat ada error), urutan _skill_ `obra/superpowers` yang tepat adalah menyesuaikan **fase kerja agen** dengan **jenis skill** (`using-superpowers` di awal -> _process/workflow skills_ -> _implementation/verification skills_).

Catatan penting: di `obra/superpowers`, `using-superpowers` dipanggil di awal sesi sebagai aturan pemanggilan _skill_, lalu **tiap peran** memakai _skill_ sesuai tanggung jawabnya agar peran tidak tumpang tindih.

---

### 1. Planner / System Architect (Perancang & Penerjemah Spek)

**Domain utama:** `.memory/01_architecture.md`, `.memory/02_progress.md`, dan bagian _Task Spec_ di `.memory/03_active_context.md` (bukan menulis kode `src/`).

- **Urutan _Skill_ yang Dipakai:**

1. `using-superpowers` — aktif di awal sesi agar aturan pemanggilan _skill_ konsisten.
2. `brainstorming` — saat menggali kebutuhan, _edge cases_, dan desain bersama Anda sebelum mengunci arsitektur.

3. `using-git-worktrees` _(opsional, jika mulai fitur/branch terisolasi)_ — menyiapkan ruang kerja bersih.

4. `writing-plans` — memecah desain menjadi _checklist_ tugas kecil di `.memory/02_progress.md` lalu menurunkan 1 _task_ aktif beserta kriteria penerimaan ke `.memory/03_active_context.md`.

---

### 2. Coder / Builder (Eksekutor Kode & _Debugger_ saat Error)

**Domain utama:** file kode aplikasi dan bagian _Execution Log_ di `.memory/03_active_context.md` (mengikuti spesifikasi dari Planner/Architect).

- **Urutan _Skill_ yang Dipakai:**

1. `using-superpowers` — memastikan _skill_ eksekusi/pengujian/debugging dipanggil sebelum mengubah kode.
2. `test-driven-development` _(atau `executing-plans` jika menjalankan rencana bertahap)_ — menulis/menjalankan tes sesuai alur _red-green-refactor_ dan mengimplementasikan _task_ aktif secara modular.

3. `dispatching-parallel-agents` _(hanya jika ada sub-tugas independen yang benar-benar tidak saling bergantung)_ — memecah pekerjaan paralel.

4. `systematic-debugging` _(saat terjadi error/gagal tes di alur Coder/Debugger)_ — menelusuri _root cause_ dulu sebelum _patch_ minimal, lalu memverifikasi ulang.

5. `verification-before-completion` — menjalankan pengecekan/tes nyata dan mencatat hasilnya di _Execution Log_ sebelum menyerahkan giliran ke Reviewer.

---

### 3. Reviewer (Auditor Kualitas & Penjaga Gerbang Git)

**Domain utama:** _diff_/perubahan kode, kepatuhan terhadap aturan proyek, centang _progress_ di `.memory/02_progress.md`, dan _git commit_ (bukan merancang fitur baru atau menulis kode fitur).

- **Urutan _Skill_ yang Dipakai:**

1. `using-superpowers` — memastikan alur audit & verifikasi dijalankan secara tertib.
2. `requesting-code-review` / `receiving-code-review` — memeriksa perubahan terhadap spesifikasi _task_ dan aturan proyek; jika ada celah/bug, mengembalikan instruksi revisi ke `.memory/03_active_context.md` (untuk Coder/Debugger).

3. `verification-before-completion` — memastikan bukti lulus cek/tes ada sebelum menyetujui _task_.

4. `finishing-a-development-branch` *(saat *task* lolos audit / fase selesai)* — menandai progres selesai, melakukan _commit_/integrasi sesuai alur Git, lalu mengembalikan estafet ke **Planner/Architect** untuk menyiapkan _task_ berikutnya.

---

### Ringkasan Siklus Antar-Agen & Skill

| Peran                   | Fokus Utama                          | _Skill_ Kunci yang Urut Dipakai                                                                                                                                                  | Keluaran / Estafet Berikutnya                                                                   |
| ----------------------- | ------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| **Planner / Architect** | Desain & pemecahan _task_            | `using-superpowers` $\rightarrow$ `brainstorming` $\rightarrow$ `writing-plans`                                                                                                  | _Task_ siap jalan di `.memory/03_active_context.md` $\rightarrow$ **Coder**                     |
| **Coder (+ Debugger)**  | Implementasi, tes & _root-cause fix_ | `using-superpowers` $\rightarrow$ `test-driven-development` / `executing-plans` $\rightarrow$ (`systematic-debugging` jika error) $\rightarrow$ `verification-before-completion` | Kode + bukti cek/tes di _Execution Log_ $\rightarrow$ **Reviewer**                              |
| **Reviewer**            | Audit kualitas, _progress_ & Git     | `using-superpowers` $\rightarrow$ _code review_ $\rightarrow$ `verification-before-completion` $\rightarrow$ `finishing-a-development-branch`                                    | _Commit_ & _checklist_ ter-update $\rightarrow$ **Planner/Architect** (untuk _task_ berikutnya) |

Apakah Anda ingin saya buatkan draf isi _system prompt_ untuk `planner.md`, `coder.md`, dan `reviewer.md` yang memetakan urutan _skill_ ini secara ringkas agar tidak membebani konteks tiap agen?
