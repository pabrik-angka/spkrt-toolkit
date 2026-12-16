// T-018: layar Scan Dokumen. node tools/webcheck.mjs run tests/browser/scan_scenario.mjs
export const name = "scan_scenario";

const ACT = 5000;
const CORS = { "access-control-allow-origin": "*", "access-control-allow-headers": "*" };
const ROWS = [["BERAS", "LAHAP"], ["ALPUKAT", "MENTEGA"], ["TEH", "SARIWURNI"], ["ES DEGAN", "SEGAR"]]
  .map(([jenis, kualitas], i) => ({ no: String(i + 1), jenis, kualitas, jumlah: "1", nilai: "1000", cara: "1", pasar: "1" }));
const OK = JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify({ rows: ROWS }) }] } }] });
const role = (value) => `[data-role="${value}"]`;

export async function run({ page, context, baseUrl }) {
  const log = [];
  let pass = 0;
  let fail = 0;
  const errors = [];
  const requests = [];
  let mode = "ok";
  let release = null;
  page.on("pageerror", (e) => errors.push(e.message));

  await context.route("https://generativelanguage.googleapis.com/**", async (route) => {
    const request = route.request();
    if (request.method() === "OPTIONS") return route.fulfill({ status: 204, headers: CORS });
    requests.push({ url: request.url(), headers: request.headers(), body: request.postData() });
    if (mode === "abort") return route.abort();
    if (mode === "hold") await new Promise((resolve) => (release = resolve));
    if (mode === "badkey") return route.fulfill({ status: 400, headers: CORS, body: "API key not valid" });
    return route.fulfill({ status: 200, headers: CORS, contentType: "application/json", body: OK });
  });

  const at = (value) => page.locator(role(value));
  const see = (value) => at(value).first().waitFor({ state: "visible", timeout: ACT });
  const tap = (value) => at(value).click({ timeout: ACT });
  const idle = async (count) => {
    const end = Date.now() + ACT;
    while (requests.length < count && Date.now() < end) await page.waitForTimeout(50);
    if (requests.length < count) throw new Error(`permintaan ke-${count} tidak terkirim`);
    await page.waitForFunction(() => document.querySelector('[data-role="scan-status"]')?.textContent === "", null, { timeout: ACT });
  };
  const check = async (id, fn) => {
    try {
      const [ok, detail] = await fn();
      ok ? pass++ : fail++;
      log.push(`${ok ? "PASS" : "FAIL"} ${id} | ${detail}`);
    } catch (error) {
      fail++;
      log.push(`FAIL ${id} | ${String(error.message).split("\n")[0]}`);
    }
  };

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${baseUrl}/index.html`);
  const photo = Buffer.from(
    await page.evaluate(() => {
      const canvas = Object.assign(document.createElement("canvas"), { width: 3000, height: 4000 });
      canvas.getContext("2d").fillRect(100, 100, 500, 500);
      return canvas.toDataURL("image/jpeg").split(",")[1];
    }),
    "base64",
  );
  const pick = async (buffer = photo) => {
    await at("scan-file").setInputFiles({ name: "a.jpg", mimeType: "image/jpeg", buffer }, { timeout: ACT });
  };
  const sentSize = () =>
    page.evaluate(async (data) => {
      const bitmap = await createImageBitmap(await (await fetch(`data:image/jpeg;base64,${data}`)).blob());
      return [bitmap.width, bitmap.height];
    }, JSON.parse(requests.at(-1).body).contents[0].parts[0].inline_data.data);

  await check("S1", async () => {
    await tap("scan-button");
    await pick();
    await see("crop-send");
    const note = await page.getByText("Foto dikirim ke Google. Pastikan nama dan alamat responden tidak ikut.").isVisible();
    await at("crop-send").evaluate((b) => (b.click(), b.click()));
    await see("scan-key-input");
    const before = requests.length;
    await at("scan-key-input").fill("k-uji");
    await tap("scan-key-save");
    await see("scan-row");
    const saved = await page.evaluate(() => localStorage.getItem("spkrt-gemini-key"));
    const sent = requests[0];
    return [
      note && before === 0 && requests.length === 1 && saved === "k-uji" && sent.headers["x-goog-api-key"] === "k-uji" && !sent.url.includes("key="),
      `catatan=${note} permintaan=${requests.length} baris=${await at("scan-row").count()}`,
    ];
  });

  await check("S2", async () => {
    const data = JSON.parse(requests[0].body).contents[0].parts[0].inline_data.data;
    const size = await sentSize();
    return [data.startsWith("/9j/") && Math.max(...size) <= 2000, `ukuran=${size}`];
  });

  await check("S13", async () => {
    await pick();
    await tap("crop-rotate");
    const next = requests.length + 1;
    await tap("crop-send");
    await idle(next);
    const [w, h] = await sentSize();
    return [w > h, `ukuran=${w}x${h}`];
  });

  await check("S7", async () => {
    mode = "abort";
    await pick();
    await tap("crop-send");
    await see("scan-retry");
    const message = await at("scan-error").textContent();
    mode = "ok";
    const again = requests.length + 1;
    await tap("scan-retry");
    await idle(again);
    mode = "hold";
    await pick();
    await tap("crop-send");
    await page.waitForFunction(() => document.querySelector('[data-role="scan-status"]')?.textContent === "Membaca tabel… bisa sampai 1 menit", null, { timeout: ACT });
    await tap("scan-close");
    mode = "ok";
    release();
    await tap("scan-button");
    await idle(again + 1);
    await see("scan-row");
    return [message.includes("Periksa internet"), `galat="${message}" baris=${await at("scan-row").count()}`];
  });

  await check("S8", async () => {
    mode = "badkey";
    await pick();
    await tap("crop-send");
    await see("scan-key-input");
    mode = "ok";
    return [(await at("scan-row").count()) === 4, "input key tampil, baris lama utuh"];
  });

  await check("S15", async () => {
    await pick(Buffer.from("bukan gambar"));
    await see("scan-error");
    const message = await at("scan-error").textContent();
    return [message === "Foto tidak bisa dibuka." && (await at("scan-file").isEnabled()), `galat="${message}"`];
  });

  log.push(`${errors.length ? "FAIL" : "PASS"} G1 tanpa pageerror | ${errors.join(" ; ")}`);
  errors.length ? fail++ : pass++;
  log.push(`RESULT scan_scenario checks=${pass + fail} pass=${pass} fail=${fail}`);
  return { pass, fail, logText: log.join("\n") + "\n", allowBrowserErrors: true };
}
