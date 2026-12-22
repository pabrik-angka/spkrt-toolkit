# Lembar Bantu: Bentrok Salinan Cadangan (T-049) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** RT di IndexedDB tidak boleh tertutup, tertimpa, atau terhapus oleh salinan yang ditulis saat IndexedDB tidak bisa dibuka.

**Architecture:** Salinan localStorage yang ditulis saat `primary === null` diberi tanda `tanpaUtama: true`. **Bentrok** = salinan bertanda, id-nya ada di IndexedDB, dan isinya berbeda. Saat bentrok, IndexedDB yang tampil, salinan ditahan, dan petugas memilih.

**Tech Stack:** HTML, ES modules, DaisyUI, `node --test`, `tools/webcheck.mjs`. Tanpa dependensi baru.

**Spec:** `.memory/decisions.md` D-058 (mengamandemen D-055 butir 4).

## Global Constraints

- DOM hanya lewat `createElement` dan `textContent`; tanpa `innerHTML` dan `console.log`.
- Tombol minimal 44 x 44 px.
- Format berkas ekspor (`versi: 1`) tidak berubah dan tidak memuat `tanpaUtama`.
- Tes lama `tests/test_lembar_store.test.js` tetap lulus tanpa diubah.
- `SHELL_VERSION` naik satu (`v14` menjadi `v15`).
- Coder tidak commit; stage path task saja.

## Review Focus

- Impor cadangan lama pada sesi tanpa IndexedDB lalu disunting: harus bentrok, bukan menimpa.
- Penulisan IndexedDB berhasil saat bentrok: salinan tidak boleh ikut terhapus.
- Penulisan IndexedDB gagal saat bentrok: salinan tidak boleh ditimpa; status `gagal`.
- "Pakai cadangan" gagal menulis: kedua versi tetap ada.
- Isi sama, hanya waktu berbeda: bukan bentrok.

---

### Task 1: Penyimpanan

**Files:**
- Modify: `pages/lembar/rt-store.js`
- Test: `tests/test_lembar_store.test.js`

**Interfaces (Produces):**
- Backend bertingkat: `conflicts(): Promise<Array<{ id, utama, cadangan }>>` (`[]` bila `primary` null atau salah satu sisi tidak terbaca; `utama` dan `cadangan` tanpa `tanpaUtama`).
- Backend bertingkat: `resolveConflict(id, pilihan: "utama" | "cadangan"): Promise<boolean>` (`false` bila tidak ada bentrok; `pilihan` lain melempar `RangeError`).
- `createRtStore`: `conflicts()` (dokumen lewat `normalizeRt`; backend tanpa `conflicts` memberi `[]`) dan `resolveConflict(id, pilihan)`.

Aturan perilaku:
- Isi dibandingkan dari semua bidang kecuali `dibuat`, `diubah`, `tanpaUtama`, tanpa bergantung urutan kunci (bidang `bl` dari T-041 otomatis ikut).
- `put` dengan `primary` null menulis `{ ...obj, tanpaUtama: true }`.
- `get` dan `getAll`: saat bentrok kembalikan `utama`; `tanpaUtama` tidak pernah ikut keluar.
- `heal`: lewati yang bentrok; yang disalin ke primer tanpa `tanpaUtama`.
- `put` dengan `primary` ada: periksa bentrok **sebelum** menulis. Bila bentrok dan tulis primer berhasil, jangan hapus sekunder. Bila bentrok dan tulis primer gagal, jangan tulis sekunder; status `gagal`, lempar `StoreUnavailableError`. Bila sekunder tidak terbaca, atau primer tidak terbaca sementara salinan bertanda ada, anggap bentrok.
- `resolveConflict`: `"utama"` menghapus sekunder; `"cadangan"` menulis primer dulu, baru menghapus sekunder.

- [ ] **Step 1: Tulis tes yang gagal** (pakai `doc`, `controllable`, `createMemoryBackend` yang sudah ada)

```js
const T1 = "2027-01-01T00:00:00.000Z";
const T2 = "2027-02-01T00:00:00.000Z";

async function bentrok() {
  const primary = controllable();
  const secondary = createMemoryBackend();
  await primary.inner.put(doc("x", T1, { dari: "lama" }));
  await createFallbackBackend(null, secondary).put(doc("x", T2, { dari: "buta" }));
  return { primary, secondary, fb: createFallbackBackend(primary, secondary) };
}

test("bentrok: heal, get, getAll tidak menutupi atau menimpa RT utama", async () => {
  const { primary, secondary, fb } = await bentrok();
  assert.equal(await fb.heal(), 0);
  assert.equal((await fb.get("x")).dari, "lama");
  assert.deepEqual((await fb.getAll()).map((d) => d.dari), ["lama"]);
  assert.equal((await primary.inner.get("x")).dari, "lama");
  assert.equal((await secondary.get("x")).dari, "buta");
  const [c] = await fb.conflicts();
  assert.deepEqual([c.id, c.utama.dari, c.cadangan.dari, "tanpaUtama" in c.cadangan], ["x", "lama", "buta", false]);
});

test("bentrok: simpan ke primer tidak menghapus salinan; primer gagal tidak menimpanya", async () => {
  const { primary, secondary, fb } = await bentrok();
  await fb.put(doc("x", T2, { dari: "suntingan" }));
  assert.equal((await secondary.get("x")).dari, "buta");
  primary.flags.put = true;
  await assert.rejects(fb.put(doc("x", T2, { dari: "lagi" })), StoreUnavailableError);
  assert.equal(fb.status(), "gagal");
  assert.equal((await secondary.get("x")).dari, "buta");
});

test("bentrok: pilih cadangan, pilih utama, dan cadangan yang gagal ditulis", async () => {
  const a = await bentrok();
  a.primary.flags.put = true;
  await assert.rejects(a.fb.resolveConflict("x", "cadangan"));
  assert.equal((await a.secondary.get("x")).dari, "buta");
  a.primary.repairAll();
  assert.equal(await a.fb.resolveConflict("x", "cadangan"), true);
  assert.equal((await a.primary.inner.get("x")).dari, "buta");
  assert.equal("tanpaUtama" in (await a.primary.inner.get("x")), false);
  assert.equal(await a.secondary.get("x"), null);

  const b = await bentrok();
  assert.equal(await b.fb.resolveConflict("x", "utama"), true);
  assert.equal((await b.primary.inner.get("x")).dari, "lama");
  assert.equal(await b.secondary.get("x"), null);
  assert.equal(await b.fb.resolveConflict("x", "utama"), false);
});

test("bentrok: isi sama bukan bentrok; salinan bertanda tanpa pasangan dipulihkan", async () => {
  const primary = createMemoryBackend();
  const secondary = createMemoryBackend();
  await primary.put(doc("sama", T1, { dari: "a" }));
  const blind = createFallbackBackend(null, secondary);
  await blind.put(doc("sama", T2, { dari: "a" }));
  await blind.put(doc("baru", T2, { dari: "b" }));
  const fb = createFallbackBackend(primary, secondary);
  assert.deepEqual(await fb.conflicts(), []);
  assert.equal(await fb.heal(), 2);
  assert.equal("tanpaUtama" in (await primary.get("baru")), false);
});

test("bentrok: impor lama lalu disunting pada sesi buta tidak menimpa RT utama", async () => {
  const primary = createMemoryBackend();
  const secondary = createMemoryBackend();
  let rt = createRt({ tahun: 2027, triwulan: 1, nomorRt: "03", now: () => new Date(T1) });
  await primary.put(addArtRow(rt));
  const blind = createRtStore(createFallbackBackend(null, secondary), { now: () => new Date(T2) });
  await blind.importAll(buildExport([rt]));
  await blind.save(await blind.get(rt.id));
  const store = createRtStore(createFallbackBackend(primary, secondary));
  assert.equal((await store.get(rt.id)).art.length, 1);
  assert.equal((await store.conflicts())[0].cadangan.art.length, 0);
});
```

- [ ] **Step 2: Jalankan** `node --test tests/test_lembar_store.test.js`. Diharapkan: tes baru GAGAL, tes lama lulus.
- [ ] **Step 3: Implementasikan** interface dan aturan di atas dalam `createFallbackBackend` dan `createRtStore`; perbarui komentar JSDoc yang menjelaskan "pilih terbaru".
- [ ] **Step 4: Jalankan** `node --test` (tanpa argumen). Diharapkan: exit 0.

### Task 2: Layar

**Files:**
- Modify: `pages/lembar/dokumen-s.js`, `sw.js`, `.memory/DESIGN.md`, `.memory/PRODUCT.md`
- Test: `tests/browser/lembar_scenario.mjs` (grup `Z1`-`Z5`), `tests/browser/pwa_scenario.mjs` atau `tests/test_pwa_assets.test.js` hanya bila versi dikunci di sana

**Interfaces (Consumes):** `store.conflicts()`, `store.resolveConflict(id, pilihan)`.

Tampilan:
- Bila `primary` null, teks status `cadangan`: `Penyimpanan: cadangan. Penyimpanan utama tidak bisa dibuka, jadi RT yang tersimpan sebelumnya mungkin tidak tampil. Data baru disimpan di cadangan peramban (localStorage). Disarankan mengekspor cadangan secara berkala.` Cadangan karena satu simpan gagal tetap memakai teks lama.
- Di bawah status, `data-role="s-conflicts"` (`role="alert"`, tersembunyi bila kosong), memuat bentrok semua periode. Satu kartu `s-conflict` (`data-id`) per RT: `RT {nomor} - Triwulan {t} {tahun}: ada salinan cadangan yang berbeda. Utama {n} baris ART, cadangan {m} baris ART.`
- Tombol: `s-conflict-download` "Unduh cadangan" (`lembar-bantu-<id>-cadangan.json` lewat `buildExport([cadangan])`), `s-conflict-use` "Pakai cadangan", `s-conflict-drop` "Buang cadangan". Dua tombol terakhir butuh dua ketukan seperti tombol Hapus ART (`ARM_MS`).
- Pilihan dijalankan lewat antrean `enqueue` (sesudah simpan yang tertunda), lalu daftar dan rincian dimuat ulang. Galat tampil di kartu.

- [ ] **Step 1: Tulis cek browser yang gagal** (`failureSwitches`, `seedRt`, `resetLembarStorage` sudah ada)
  - `Z1`: tanam RT `03` dengan 1 baris; muat `?idb=fail`; teks status memuat "mungkin tidak tampil"; daftar kosong; tambah RT `03` berhasil.
  - `Z2`: muat normal; satu `s-conflict` berteks "Utama 1 baris ART, cadangan 0 baris ART"; membuka RT `03` menampilkan 1 `s-art-row`.
  - `Z3`: "Unduh cadangan" menghasilkan berkas dengan `rts[0].art.length === 0` dan tanpa `tanpaUtama`; kartu tetap ada.
  - `Z4`: "Pakai cadangan" satu ketukan tidak mengubah apa pun; ketukan kedua menghilangkan kartu, RT `03` berisi 0 baris, kunci `spkrt-lembar-rt:` kosong.
  - `Z5`: ulangi Z1-Z2, "Buang cadangan" dua ketukan: kartu hilang, RT `03` tetap 1 baris, kunci cadangan kosong; tombol di kartu >= 44 px dan tidak ada gulir horizontal pada 390 px.
- [ ] **Step 2: Jalankan** `node tools/webcheck.mjs run tests/browser/lembar_scenario.mjs`. Diharapkan: `Z1`-`Z5` GAGAL.
- [ ] **Step 3: Implementasikan** tampilan di atas, naikkan `SHELL_VERSION`, dan tambahkan satu-dua kalimat tentang bentrok di `DESIGN.md` dan `PRODUCT.md`.
- [ ] **Step 4: Jalankan** `node --test`, lalu `lembar_scenario` dan `pwa_scenario`. Diharapkan: semua exit 0.
- [ ] **Step 5: Stage** path task, isi Bukti, kirim handoff ke Reviewer.
