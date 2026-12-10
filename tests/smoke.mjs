// Browser smoke test: opens silicon-sprint.html from disk in headless Chrome and checks that it
// actually works, not just that it parses. Run by CI on every push, and by agents before pushing:
//   npm install --no-save playwright-core@1.65.2 && node tests/smoke.mjs
// Uses the Chrome installed on the machine (CHROME_PATH, default /usr/bin/google-chrome).
import { chromium } from "playwright-core";
import { pathToFileURL } from "node:url";
import { resolve } from "node:path";
import { writeFileSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";

const page_url = pathToFileURL(resolve("silicon-sprint.html")).href;
const failures = [];
const check = (ok, what) => { console.log((ok ? "PASS " : "FAIL ") + what); if (!ok) failures.push(what); };

const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH || "/usr/bin/google-chrome",
  args: ["--enable-unsafe-webgpu", "--use-angle=swiftshader", "--use-webgpu-adapter=swiftshader"],
});
const page = await browser.newPage({ viewport: { width: 1200, height: 900 } });
const errors = [];
page.on("pageerror", e => errors.push(String(e)));
page.on("console", m => { if (m.type() === "error") errors.push(m.text()); });
const requests = [];
page.on("request", r => { if (!r.url().startsWith("file:") && !r.url().startsWith("blob:") && !r.url().startsWith("data:")) requests.push(r.url()); });

const waitIdle = async (sel, maxMs) => {
  const t0 = Date.now();
  while (Date.now() - t0 < maxMs) { await page.waitForTimeout(500); if (await page.isEnabled(sel)) return true; }
  return false;
};

try {
  await page.goto(page_url);
  await page.waitForTimeout(1000);
  check((await page.title()).startsWith("Silicon Sprint"), "page opens from file://");

  // Benchmark: quick run on 2 threads.
  await page.fill("#threads", "2"); await page.dispatchEvent("#threads", "change");
  await page.selectOption("#benchLen", "quick");
  await page.click("#runAll");
  check(await waitIdle("#runAll", 180000), "Run all finishes");
  const scores = await page.evaluate(() => lastScores);
  check(scores.single && scores.single.score > 0, "CPU single-core score > 0");
  check(scores.multi && scores.multi.score > 0, "CPU multi-core score > 0");
  const hasGpu = await page.evaluate(async () => !!(navigator.gpu && await navigator.gpu.requestAdapter()));
  if (hasGpu) check(scores.gpu && scores.gpu.gflops > 0 && scores.gpu.gbps > 0, "GPU scores > 0");
  else console.log("SKIP GPU scores (no WebGPU adapter on this machine)");

  // Stop works mid-benchmark and leaves no threads running.
  await page.click("#runSingle"); await page.waitForTimeout(1500); await page.click("#stopBench");
  check(await waitIdle("#runSingle", 10000), "Stop ends a benchmark");
  check(await page.evaluate(() => activeWorkers.length === 0), "no background threads left after Stop");

  // Short CPU stress test records data and saves a result.
  await page.click("button[data-tab=stress]");
  await page.selectOption("#stressWhat", "cpu");
  await page.evaluate(() => setTimeout(() => { stopFlag = true; }, 12000));
  await page.click("#runStress");
  check(await waitIdle("#runStress", 30000), "stress test stops");
  check(await page.evaluate(() => stress.cpu.length >= 10 && stress.cpu.every(x => x > 0)), "stress test records CPU speed every second");

  // Importing a doctored results file must not run code or break the Results tab.
  const dir = mkdtempSync(resolve(tmpdir(), "ss-"));
  const file = resolve(dir, "evil.json");
  writeFileSync(file, JSON.stringify({ results: [
    { date: "2026-01-01T00:00:00Z", type: "<img src=x onerror=window.PWNED=1>", device: { name: "a", os: "b", browser: "c" }, single: { score: 5 } },
    { date: "2026-01-02T00:00:00Z", type: "benchmark", device: { name: "a", os: "b", browser: "c", threads: "<img src=x onerror=window.PWNED=2>" }, single: { score: 5 } },
    { date: "2026-01-03T00:00:00Z", type: "stress", device: { name: "a", os: "b", browser: "c" } },
    "junk",
  ] }));
  await page.click("button[data-tab=results]");
  await page.setInputFiles("#importRes", file);
  await page.waitForTimeout(800);
  check(!(await page.evaluate(() => window.PWNED)), "imported file can't run code");
  check((await page.innerText("#resMsg")).includes("Skipped 3"), "invalid imported entries are skipped");
  await page.reload(); await page.waitForTimeout(800); await page.click("button[data-tab=results]");
  check((await page.locator("#resTable tr").count()) >= 3, "Results tab still works after import and reload");

  check(errors.length === 0, "no page errors" + (errors.length ? ": " + errors.join(" | ") : ""));
  check(requests.length === 0, "no network requests" + (requests.length ? ": " + requests.join(", ") : ""));
} catch (e) {
  failures.push("crashed: " + e.message); console.log("FAIL crashed: " + e.message);
} finally {
  await browser.close();
}
if (failures.length) { console.log(`\n${failures.length} check(s) failed`); process.exit(1); }
console.log("\nAll checks passed");
