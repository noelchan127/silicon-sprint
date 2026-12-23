// Regenerates the README screenshots in docs/screenshots/ from example data (not a real run).
// Run from the repo root: npm install --no-save playwright-core@1.65.2 && node docs/screenshots/make-screenshots.mjs "$PWD/silicon-sprint.html"
// (set CHROME_PATH if Chrome is not at /usr/bin/google-chrome)
import { chromium } from "playwright-core";
const b = await chromium.launch({ executablePath: process.env.CHROME_PATH || "/usr/bin/google-chrome" });
const ctx = await b.newContext({ viewport: { width: 1100, height: 900 }, deviceScaleFactor: 2, colorScheme: "dark",
  userAgent: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36" });
await ctx.addInitScript(() => { Object.defineProperty(navigator, "hardwareConcurrency", { get: () => 12 }); Object.defineProperty(navigator, "deviceMemory", { get: () => 8 }); Object.defineProperty(navigator, "getBattery", { get: () => undefined }); });
const p = await ctx.newPage();
await p.goto("file://" + process.argv[2]); await p.waitForTimeout(800);
const dev = (n, g) => ({ name: n, os: "Windows", browser: "Chrome 143", threads: 12, gpu: g });
await p.evaluate(dev0 => {
  gpuInfoText = "nvidia · ampere"; renderDevInfo(); $("devName").value = "Desktop";
  lastScores = { single: { score: 1930, int: 1985, float: 2104, mem: 1720, threads: 1 }, multi: { score: 12840, int: 13410, float: 14020, mem: 11230, threads: 12 },
    ram: { read: 38.1, write: 22.7, copy: 40.3, latency: 82.4 }, gpu: { gflops: 15200, gbps: 380.5 } };
  renderScores(); $("benchProgWrap").style.display = ""; $("benchProg").style.width = "100%"; $("benchStatus").textContent = "Done.";
}, null);
const shot = async (name) => { await p.evaluate(() => { window.scrollTo(0, 0); document.activeElement && document.activeElement.blur(); }); await p.waitForTimeout(400); await p.screenshot({ path: `docs/screenshots/${name}.png`, fullPage: true }); };
await shot("benchmark", "#tab-bench");
// Stress: 5 minutes of example data; the CPU eases off a little, the GPU holds steady.
await p.click("button[data-tab=stress]");
await p.evaluate(() => {
  let s = 7; const n = () => { s = (s * 16807) % 2147483647; return (s / 2147483647 - 0.5); };
  const cpu = [], gpu = [];
  for (let i = 0; i < 300; i++) { const f = i < 40 ? 1 : 1 - 0.09 * Math.min(1, (i - 40) / 120); cpu.push(12700 * f * (1 + n() * 0.02)); gpu.push(15100 * (i < 3 ? 0.97 : 1) * (1 + n() * 0.012)); }
  stress = { cpu, gpu, dur: 300, what: "both", elapsed: 300 }; drawStress(); stressSummary(true); $("stressStatus").textContent = "Finished.";
});
await shot("stress-test", "#tab-stress");
// Results: several example devices, compared against the work laptop.
await p.click("button[data-tab=results]");
await p.evaluate(() => { const dev = (n, os, g, t) => ({ name: n, os, browser: "Chrome 143", threads: t, gpu: g });
  setResults([
   { type: "benchmark", method: 2, date: "2026-12-16T10:00:00Z", device: dev("Work laptop", "Windows", "intel · xe-lpg", 22), single: { score: 1480 }, multi: { score: 9120, threads: 22 }, ram: { read: 29.4, write: 18.2, copy: 31.0, latency: 169.3 }, gpu: { gflops: 1650, gbps: 48.2 } },
   { type: "benchmark", method: 2, date: "2026-12-15T10:00:00Z", device: dev("Desktop", "Windows", "nvidia · ampere", 12), single: { score: 1930 }, multi: { score: 12840, threads: 12 }, ram: { read: 38.1, write: 22.7, copy: 40.3, latency: 82.4 }, gpu: { gflops: 15200, gbps: 380.5 } },
   { type: "benchmark", method: 2, date: "2026-12-14T10:00:00Z", device: dev("Tablet", "Android", "qualcomm · adreno", 8), single: { score: 1350 }, multi: { score: 6100, threads: 8 }, ram: { read: 24.8, write: 16.1, copy: 27.5, latency: 141.0 }, gpu: { gflops: 1900, gbps: 41.7 } },
   { type: "stress", date: "2026-12-16T11:00:00Z", device: dev("Work laptop", "Windows", "intel · xe-lpg", 22), stress: { what: "both", secs: 600, cpuStart: 8800, cpuEnd: 81, gpuStart: 1600, gpuEnd: 90 } },
   { type: "stress", date: "2026-12-15T11:00:00Z", device: dev("Desktop", "Windows", "nvidia · ampere", 12), stress: { what: "both", secs: 300, cpuStart: 12700, cpuEnd: 91, gpuStart: 15100, gpuEnd: 99 } } ]);
  setBaseline("2026-12-16T10:00:00.000Z|Work laptop"); renderResults(); document.activeElement.blur(); });
await shot("results", "#tab-results");
// Light theme version of the results, to show both themes.
await p.evaluate(() => { applyTheme("light"); });
await shot("results-light", "#tab-results");
await b.close();
