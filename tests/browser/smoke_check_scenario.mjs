// Skenario smoke untuk memverifikasi mode `run` pada tools/webcheck.mjs.
export const name = "smoke_check_scenario";

export async function run({ page, baseUrl, timeout }) {
  const log = [];
  let pass = 0;
  let fail = 0;

  await page.goto(`${baseUrl}/tests/browser/spike_db.html?s=reset`, { waitUntil: "load", timeout });
  await page.waitForFunction(
    () => (document.querySelector("#log")?.textContent ?? "").includes("RESULT"),
    null,
    { timeout },
  );
  const text = await page.locator("#log").textContent();
  if (text && text.includes("OPFS root sesudah reset")) {
    pass++;
    log.push("PASS smoke_run: halaman reset terbuka dan OPFS bersih");
  } else {
    fail++;
    log.push("FAIL smoke_run: log reset tidak sesuai");
  }
  return { pass, fail, logText: log.join("\n") + "\n" };
}
