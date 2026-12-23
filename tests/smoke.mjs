// Browser smoke test: opens silicon-sprint.html from disk in headless Chrome and checks that it
// actually works, not just that it parses. Run by CI on every push, and by agents before pushing:
//   npm install --no-save playwright-core@1.65.2 && node tests/smoke.mjs
// Uses the Chrome installed on the machine (CHROME_PATH, default /usr/bin/google-chrome).
import { chromium } from "playwright-core";
import { pathToFileURL } from "node:url";
import { resolve } from "node:path";
import { writeFileSync, mkdtempSync, readFileSync, existsSync } from "node:fs";
import { createServer } from "node:http";
import { extname, join, normalize } from "node:path";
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
  const ram = scores.ram;
  check(ram && ram.read > 0 && ram.write > 0 && ram.copy > 0, "RAM read, write and copy speeds > 0");
  check(ram && ram.latency > 1 && ram.latency < 5000, "RAM latency is a plausible number of nanoseconds");
  check(await page.evaluate(() => activeWorkers.length === 0), "no background threads left after the RAM test");
  check(await page.evaluate(() => ramWasmOk), "fast WebAssembly read routine is available");
  check(ram && !ram.reduced, "RAM test used the full block (no false 'couldn't set aside' warning)");
  const hasGpu = await page.evaluate(async () => !!(navigator.gpu && await navigator.gpu.requestAdapter()));
  if (hasGpu) check(scores.gpu && scores.gpu.gflops > 0 && scores.gpu.gbps > 0, "GPU scores > 0");
  else console.log("SKIP GPU scores (no WebGPU adapter on this machine)");

  // Stop works mid-benchmark and leaves no threads running.
  await page.click("#runSingle"); await page.waitForTimeout(1500); await page.click("#stopBench");
  check(await waitIdle("#runSingle", 10000), "Stop ends a benchmark");
  check(await page.evaluate(() => activeWorkers.length === 0), "no background threads left after Stop");
  await page.click("#runRam"); await page.waitForTimeout(2500); await page.click("#stopBench");
  check(await waitIdle("#runRam", 10000), "Stop ends a RAM test");
  check(await page.evaluate(() => activeWorkers.length === 0), "no background threads left after stopping the RAM test");
  // 6 threads used to round the block below 512 MB and show a false warning.
  check(await page.evaluate(async () => { stopFlag = false; const r = await runRamTest(6, "read", 512*MB, {warm:200, meas:300}, null); return !r.reduced; }), "odd thread counts don't trigger the reduced-block warning");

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
    { date: "2026-01-04T00:00:00Z", type: "benchmark", device: { name: "a", os: "b", browser: "c" }, ram: { read: "<img src=x onerror=window.PWNED=3>", latency: 80 } },
    "junk",
  ] }));
  await page.click("button[data-tab=results]");
  await page.setInputFiles("#importRes", file);
  await page.waitForTimeout(800);
  check(!(await page.evaluate(() => window.PWNED)), "imported file can't run code");
  check((await page.innerText("#resMsg")).includes("Skipped 4"), "invalid imported entries are skipped");
  await page.reload(); await page.waitForTimeout(800); await page.click("button[data-tab=results]");
  check((await page.locator("#tab-results [data-del]").count()) >= 2, "Results tab still works after import and reload");
  check((await page.locator("#resStress [data-del]").count()) >= 1 && (await page.locator("#resTable [data-del]").count()) >= 1, "benchmark and stress results are shown in separate tables");

  // RAM edge cases, run directly with short timings.
  const ramCase = (fn, arg) => page.evaluate(fn, arg);
  check(await ramCase(async () => { stopFlag = false; ramTestHooks = { failAbove: 64*MB }; try { const r = await runRamTest(2, "read", 512*MB, {warm:200, meas:300}, null); return r.reduced && r.bytes === 128*MB && r.rate > 0; } finally { ramTestHooks = {}; } }),
    "RAM test retries with a smaller block when memory runs out");
  check(await ramCase(async () => { stopFlag = false; ramTestHooks = { failAbove: 1 }; const t0 = performance.now(); try { await runRamTest(64, "read", 128*MB, {warm:200, meas:300}, null); return false; } catch(e) { return e.alloc === true && performance.now() - t0 < 15000; } finally { ramTestHooks = {}; } }),
    "RAM test with many threads gives up cleanly when no block size fits");
  for (const [when, pattern] of [["start", /thread error/], ["mid", /thread failed/]])
    check(await ramCase(async ([when, src]) => { stopFlag = false; ramTestHooks = { crashForTest: when }; const t0 = performance.now(); try { await runRamTest(1, "write", 64*MB, {warm:3000, meas:3000}, null); return false; } catch(e) { return new RegExp(src).test(e.message) && performance.now() - t0 < 4000; } finally { ramTestHooks = {}; killWorkers(); } }, [when, pattern.source]),
      `a RAM thread that crashes (${when === "start" ? "at start-up" : "mid-test"}) stops the test straight away`);
  check(await ramCase(async () => { stopFlag = false; const was = ramWasmOk; ramWasmOk = false; try { const r = await runRamTest(2, "read", 64*MB, {warm:200, meas:300}, null); return r.slow === true && r.rate > 0; } finally { ramWasmOk = was; } }),
    "RAM read falls back to JavaScript and flags the result as possibly understated");
  check(await ramCase(async () => { stopFlag = false; const r = await runRamTest(2, "read", 64*MB, {warm:200, meas:300}, null); return r.slow === false; }),
    "RAM read uses the fast WebAssembly routine on every thread");
  check(await ramCase(() => { lastScores = { ram: { read: 20, latency: 100 } }; renderScores(); return document.querySelector("#scoreGrid").textContent.includes("RAM write"); }),
    "a partial RAM result doesn't break the Scores display");

  // The stress test stops with an error if a CPU thread crashes.
  check(await page.evaluate(async () => {
    const start = startWorkers;
    startWorkers = async (...a) => { const m = await start(...a); setTimeout(() => activeWorkers[0] && activeWorkers[0].onerror({ message: "test crash" }), 2500); return m; };
    try { $("stressWhat").value = "cpu"; await runStress(); return /Error: CPU load stopped/.test($("stressStatus").textContent) && activeWorkers.length === 0; }
    finally { startWorkers = start; }
  }), "stress test stops with an error if a CPU thread crashes");
  // Run all with fewer threads names both tests in the thread note.
  check(await page.evaluate(() => threadNote({ multi: { threads: 2 }, ram: { threads: 2 } }, 8) === "Multi-core and the RAM test used 2 of 8 threads (your setting)."
    && threadNote({ ram: { threads: 2 } }, 8).startsWith("The RAM test used") && threadNote({ multi: { threads: 8 } }, 8) === ""), "thread note names every test that used fewer threads");

  // A valid imported RAM result shows in the Results table.
  const good = resolve(dir, "good.json");
  writeFileSync(good, JSON.stringify({ results: [{ date: "2026-02-01T00:00:00Z", type: "benchmark", device: { name: "RAM box", os: "b", browser: "c" }, ram: { read: 30.5, write: 11.2, copy: 32.1, latency: 98.7, threads: 8, mb: 512, latMB: 256 } }] }));
  await page.setInputFiles("#importRes", good); await page.waitForTimeout(800);
  check(await page.evaluate(() => { const row = [...document.querySelectorAll("#resTable tr")].find(tr => tr.textContent.includes("RAM box")); return !!row && ["30.5","11.2","32.1","98.7"].every(v => [...row.cells].some(td => td.textContent.trim() === v)); }), "a valid imported RAM result is shown with each figure in its own column");
  check(await page.evaluate(() => { const dev = n => ({ name: n, os: "b", browser: "c" });
    setResults([{ type: "benchmark", date: "2026-03-01T00:00:00.000Z", device: dev("A"), single: { score: 900 }, ram: { read: 20, latency: 120 } },
                 { type: "benchmark", date: "2026-03-02T00:00:00.000Z", device: dev("B"), single: { score: 1200 }, ram: { read: 30, latency: 90 } }]);
    renderResults(); const best = [...document.querySelectorAll("#resTable td.best")].map(td => td.textContent.trim());
    return best.length === 3 && best.includes("1,200") && best.includes("30.0") && best.includes("90.0") && $("resStressWrap").style.display === "none"; }),
    "best figure in each column is highlighted (lowest for latency)");
  check((await page.innerText("#tab-stress")).includes("Space heater mode") && (await page.innerText("#tab-stress")).includes("please don't actually use it to heat a room"), "stress tab shows the space heater joke with its warning");
  check((await page.innerText("#tab-stress h2")).includes("(space heater mode)"), "stress test title says (space heater mode)");

  // With browser storage blocked (private browsing), imports and deletes still work for the visit.
  const priv = await browser.newPage();
  await priv.addInitScript(() => { const no = () => { throw new Error("blocked"); }; Storage.prototype.getItem = no; Storage.prototype.setItem = no; Storage.prototype.removeItem = no; });
  await priv.goto(page_url); await priv.waitForTimeout(500); await priv.click("button[data-tab=results]");
  await priv.setInputFiles("#importRes", good); await priv.waitForTimeout(500);
  const rowsAfterImport = await priv.locator("#tab-results [data-del]").count();
  await priv.click("#tab-results [data-del]"); await priv.waitForTimeout(300);
  const rowsAfterDelete = await priv.locator("#tab-results [data-del]").count();
  check(rowsAfterImport === 1 && rowsAfterDelete === 0, "import and delete work when browser storage is blocked");
  check(await priv.evaluate(() => { setResults([{ type: "benchmark", date: "2026-03-01T00:00:00.000Z", device: { name: "A" }, single: { score: 900 } }, { type: "benchmark", date: "2026-03-02T00:00:00.000Z", device: { name: "B" }, single: { score: 1200 } }]);
    renderResults(); document.querySelector(".basebtn").click(); return !!document.querySelector("#resTable tr.base") && !!document.querySelector("#resTable .rel"); }), "Set baseline works when browser storage is blocked");
  await priv.close();

  // Browser storage full: new results are kept for the visit instead of disappearing.
  const full = await browser.newPage(); const fullErrors = []; full.on("pageerror", e => fullErrors.push(e.message));
  await full.addInitScript(() => { const set = Storage.prototype.setItem; Storage.prototype.setItem = function(k, v){ if (k === "ocgb_results" && window.__full !== false) throw new DOMException("full", "QuotaExceededError"); return set.call(this, k, v); };
    set.call(localStorage, "ocgb_results", JSON.stringify([{ type: "benchmark", date: "2026-01-01T00:00:00.000Z", device: { name: "old" }, single: { score: 10 } }])); });
  await full.goto(page_url); await full.waitForTimeout(300);
  check(await full.evaluate(() => { saveResult({ type: "benchmark", single: { score: 1234 } }); const a = allResults(); return a.length === 2 && a[0].single.score === 1234; }), "new results aren't lost when browser storage is full");
  check(await full.evaluate(() => { window.__full = false; setResults([]); const cleared = allResults().length === 0 && $("storageWarn").style.display === "none";
    saveResult({ type: "benchmark", single: { score: 77 } }); const a = allResults(), stored = JSON.parse(localStorage.getItem("ocgb_results"));
    return cleared && a.length === 1 && a[0].single.score === 77 && stored.length === 1; }), "after storage frees up, Delete all and new results work normally");
  check(fullErrors.length === 0, "no page errors with storage full" + (fullErrors.length ? ": " + fullErrors.join(" | ") : ""));
  await full.close();
  // Damaged "last scores" in browser storage don't stop the page starting or inject markup.
  const bad = await browser.newPage(); const badErrors = []; bad.on("pageerror", e => badErrors.push(e.message));
  await bad.addInitScript(() => { try { localStorage.setItem("ocgb_lastScores", JSON.stringify({ gpu: { gflops: "<img src=x onerror=window.PWNED=9>" }, multi: { score: 5, threads: "<b id=inj>x</b>" }, ram: 7 })); } catch(e) {} });
  await bad.goto(page_url); await bad.waitForTimeout(500);
  check(badErrors.length === 0 && await bad.evaluate(() => !window.PWNED && !document.getElementById("inj") && $("scoreGrid").textContent.includes("Multi-core") && $("devInfo").textContent.includes("Browser")),
    "damaged saved scores don't break the page" + (badErrors.length ? ": " + badErrors.join(" | ") : ""));
  await bad.evaluate(() => localStorage.removeItem("ocgb_lastScores")); await bad.close();

  // A GPU that stops mid-stress-test is reported as stopped, not as throttling, and isn't saved as a throttled result.
  check(await page.evaluate(() => { stress = { cpu: [], gpu: Array(60).fill(100).concat(Array(30).fill(0)), gpuErr: "GPU load stopped: test", elapsed: 90, dur: 0 };
    const notes = stressSummary(true); return !notes.some(([, t]) => /throttling/.test(t)) && $("stressGrid").textContent.includes("stopped"); }),
    "a GPU that stops mid-test isn't reported as throttling");
  // A result that finishes while the Results tab is open shows up straight away; a short stress run isn't colour-coded.
  check(await page.evaluate(() => { document.querySelector("button[data-tab=results]").click(); const before = document.querySelectorAll("#resStress [data-del]").length;
    saveResult({ type: "stress", stress: { what: "cpu", secs: 20, cpuEnd: 50, gpuEnd: null, cpuStart: 1000, gpuStart: null } });
    const rows = document.querySelectorAll("#resStress [data-del]").length, cell = [...document.querySelectorAll("#resStress td")].find(td => td.textContent.trim() === "50%");
    return rows === before + 1 && cell && !cell.querySelector(".bad"); }), "Results tab updates when a run finishes, and short stress runs aren't colour-coded");
  // If the GPU is reset by the system, a waiting GPU test gives up instead of hanging.
  check(await page.evaluate(async () => { const g = await initGpu(); if (!g) return true; const k = await makeFmaKernel(g);
    g.device.destroy(); const r = await Promise.race([k.dispatch().then(() => "done", () => "failed"), sleep(4000).then(() => "hung")]); return r !== "hung"; }),
    "a GPU reset can't leave a test waiting forever");
  // GPU reset while batches are queued (pump) doesn't cause an unhandled error.
  check(await page.evaluate(async () => { let unhandled = 0; const h = () => unhandled++; window.addEventListener("unhandledrejection", h);
    try { const g = await initGpu(); if (!g) return true; const k = await makeFmaKernel(g);
      const p = k.pump(() => {}, () => false).then(() => "done", () => "failed"); g.device.destroy();
      const r = await Promise.race([p, sleep(4000).then(() => "hung")]); await sleep(500); return r !== "hung" && unhandled === 0; }
    finally { window.removeEventListener("unhandledrejection", h); } }), "a GPU reset with batches queued causes no unhandled errors");
  // A GPU-only stress test stops (rather than running on forever) when the GPU fails.
  check(await page.evaluate(async () => { const mk = makeFmaKernel;
    makeFmaKernel = async g => { const k = await mk(g); return Object.assign({}, k, { pump: () => sleep(2000).then(() => { throw new Error("test reset"); }) }); };
    const guard = setTimeout(() => { stopFlag = true; }, 15000);
    try { $("stressWhat").value = "gpu"; $("stressDur").value = "0"; await runStress();
      return /^Error: GPU load stopped/.test($("stressStatus").textContent) && !stopFlag; }
    finally { clearTimeout(guard); makeFmaKernel = mk; $("stressDur").value = "300"; } }), "a GPU-only stress test stops when the GPU fails");
  // The hidden-tab warning stays visible after a run ends, and clears when the next one starts.
  check(await page.evaluate(() => { $("hiddenWarn").style.display = "block"; setBusy(null); const kept = $("hiddenWarn").style.display === "block";
    setBusy("bench"); const cleared = $("hiddenWarn").style.display === "none"; setBusy(null); return kept && cleared; }), "hidden-tab warning stays after the run and clears on the next");
  // The throttling verdict uses the same rounded figure as the Results colours (92.6% shows as 93% = held up).
  check(await page.evaluate(() => { stress = { cpu: Array(45).fill(100).concat(Array(15).fill(92.6)), gpu: [], elapsed: 60, dur: 0 };
    return stressSummary(true).some(([c, t]) => c === "good" && t.includes("93%")); }), "throttling verdict matches the rounded figure");
  // A single test that's skipped says so instead of "Done.".
  check(await page.evaluate(async () => { const ig = initGpu; initGpu = async () => { gpuError = "test: no GPU"; return null; };
    try { await runBench("gpu"); return $("benchStatus").textContent.startsWith("Skipped"); } finally { initGpu = ig; } }), "a skipped single test doesn't say Done");
  // Copy as text includes stress start speeds; the title bar colour follows the theme.
  check(await page.evaluate(() => resultLine({ type: "stress", stress: { what: "both", secs: 300, cpuStart: 8800, cpuEnd: 81, gpuStart: 1600, gpuEnd: null, gpuStopped: true } }).includes("CPU started at 8,800 pts, ended at 81% · GPU started at 1,600 GFLOPS, then stopped")),
    "copied stress results include start speeds and a stopped GPU");
  check(await page.evaluate(() => { const m = () => document.querySelector("meta[name=theme-color]").content, a = m(); $("themeBtn").click(); const b = m(); $("themeBtn").click(); return a !== b && m() === a; }), "title bar colour follows the theme");
  // Clicking a heading sorts the table (best first, again to reverse); missing figures stay at the bottom; Device stays pinned.
  check(await page.evaluate(() => { document.querySelector("button[data-tab=results]").click(); const dev = n => ({ name: n, os: "b", browser: "c" });
    setResults([{ type: "benchmark", date: "2026-03-01T00:00:00.000Z", device: dev("A"), single: { score: 900 }, ram: { read: 20, latency: 120 } },
                { type: "benchmark", date: "2026-03-02T00:00:00.000Z", device: dev("B"), single: { score: 1200 }, ram: { read: 30, latency: 90 } },
                { type: "benchmark", date: "2026-03-03T00:00:00.000Z", device: dev("C"), gpu: { gflops: 500, gbps: 20 } }]);
    resSort = { bench: { key: "date", dir: -1 }, stress: { key: "date", dir: -1 } }; renderResults();
    const names = () => [...document.querySelectorAll("#resTable tbody tr")].map(tr => tr.cells[0].querySelector("b").textContent).join("");
    const click = k => document.querySelector(`[data-sort="bench:${k}"]`).click();
    const byDate = names(); click("single"); const best = names(); click("single"); const rev = names(); click("latency"); const lat = names();
    const pinned = getComputedStyle(document.querySelector("#resTable tbody td")).position === "sticky";
    const del = document.querySelector("#resTable tbody tr [data-del]"); del.click(); const afterDel = names();   // deletes the row shown first (B), not position 0
    resSort = { bench: { key: "date", dir: -1 }, stress: { key: "date", dir: -1 } }; store.set("resSort", resSort);
    return byDate === "CBA" && best === "BAC" && rev === "ABC" && lat === "BAC" && pinned && afterDel === "AC"; }),
    "Results headings sort (missing figures last), Device column is pinned, and Delete removes the right row after sorting");
  // Comparing against a baseline shows each figure as a % of it (latency inverted, so above 100% is always better).
  check(await page.evaluate(() => { document.querySelector("button[data-tab=results]").click(); const dev = n => ({ name: n, os: "b", browser: "c" });
    setResults([{ type: "benchmark", date: "2026-03-01T00:00:00.000Z", device: dev("A"), single: { score: 900 }, ram: { read: 20, latency: 120 } },
                { type: "benchmark", date: "2026-03-02T00:00:00.000Z", device: dev("B"), single: { score: 1200 }, ram: { read: 30, latency: 90 } }]);
    setBaseline(""); renderResults();
    const rowOf = n => [...document.querySelectorAll("#resTable tbody tr")].find(tr => tr.cells[0].textContent.startsWith(n));
    rowOf("A").querySelector(".basebtn").click();
    const rowB = [...document.querySelectorAll("#resTable tbody tr")].find(tr => tr.cells[0].textContent.startsWith("B"));
    const rels = [...rowB.querySelectorAll(".rel")].map(e => e.textContent).join(",");
    const marked = !!document.querySelector("#resTable tr.base .basebtn.on") && $("baseNote").textContent.startsWith("Comparing with A");
    rowOf("A").querySelector(".basebtn").click(); const off = !document.querySelector("#resTable .rel") && !document.querySelector("#resTable tr.base");
    rowOf("A").querySelector(".basebtn").click(); setResults([]); setResults([{ type: "benchmark", date: "2026-03-02T00:00:00.000Z", device: dev("B"), single: { score: 1200 } }]); renderResults();
    const cleared = !document.querySelector("#resTable tr.base") && $("baseNote").textContent.startsWith("To compare"); setBaseline("");
    return rels === "133%,150%,133%" && marked && off && cleared; }), "Set baseline button shows each figure as a % of that result, clicking again stops, and deleting it resets");
  // Sorting or setting a baseline keeps keyboard focus on the button that was pressed.
  check(await page.evaluate(() => { const dev = n => ({ name: n, os: "b", browser: "c" });
    setResults([{ type: "benchmark", date: "2026-03-01T00:00:00.000Z", device: dev("A"), single: { score: 900 } }, { type: "benchmark", date: "2026-03-02T00:00:00.000Z", device: dev("B"), single: { score: 1200 } }]);
    renderResults(); document.querySelector('[data-sort="bench:single"]').click(); const f1 = document.activeElement.dataset.sort === "bench:single";
    document.querySelector(".basebtn").click(); const f2 = document.activeElement.classList.contains("basebtn") && document.activeElement.classList.contains("on");
    setBaseline(""); resSort = { bench: { key: "date", dir: -1 }, stress: { key: "date", dir: -1 } }; store.set("resSort", resSort); setResults([]); renderResults();
    return f1 && f2; }), "keyboard focus stays on the sort or baseline button after the table redraws");
  // Round-2 review: copied text, winning-cell weight, heading layout, stale baseline, rounding, focus after delete.
  check(await page.evaluate(() => resultLine({ type: "stress", stress: { what: "both", secs: 60, cpuStart: 9500, cpuEnd: 96, gpuStart: null, gpuEnd: null, gpuStopped: true } }) === "CPU + GPU for 1:00 · CPU started at 9,500 pts, ended at 96% · GPU stopped"),
    "copied text says the GPU stopped when it failed before a start speed was measured");
  check(await page.evaluate(() => { const dev = n => ({ name: n, os: "b", browser: "c" });
    setResults([{ type: "benchmark", date: "2026-03-01T00:00:00.000Z", device: dev("A"), single: { score: 900 } }, { type: "benchmark", date: "2026-03-02T00:00:00.000Z", device: dev("B"), single: { score: 1200 } },
                { type: "benchmark", date: "2026-03-03T00:00:00.000Z", device: dev("C"), single: { score: 1000 } }, { type: "stress", date: "2026-03-04T00:00:00.000Z", device: dev("S"), stress: { what: "cpu", secs: 300, cpuEnd: 92.6, cpuStart: 1000 } }]);
    setBaseline("2026-03-01T00:00:00.000Z|A"); renderResults();
    const win = document.querySelector("#resTable td.best .rel"), lose = [...document.querySelectorAll("#resTable .rel")].find(e => !e.closest(".best"));
    const sameWeight = win && lose && getComputedStyle(win).fontWeight === getComputedStyle(lose).fontWeight;
    document.querySelector('[data-sort="bench:single"]').click(); const btn = document.querySelector('[data-sort="bench:single"]');
    const arrowByTitle = btn.innerHTML.indexOf("arr") >= 0 && !document.querySelector('[data-sort="bench:read"] .arr');
    const lat = document.querySelector('[data-sort="bench:latency"]').innerHTML, unitFlush = lat.indexOf("<br>") < 0 || lat.indexOf("arr") < 0;
    const rounded = !!document.querySelector("#resStress .ok") && document.querySelector("#resStress .ok").textContent === "93%";
    const rowOf = n => [...document.querySelectorAll("#resTable tbody tr")].find(tr => tr.cells[0].textContent.startsWith(n));
    rowOf("A").querySelector("[data-del]").click(); const stale = baselineKey === "" && store.get("baseline", "x") === "";
    const focusKept = document.activeElement && document.activeElement.dataset.del != null;
    setResults([]); renderResults(); resSort = { bench: { key: "date", dir: -1 }, stress: { key: "date", dir: -1 } }; store.set("resSort", resSort);
    return sameWeight && arrowByTitle && unitFlush && rounded && stale && focusKept; }),
    "winning-cell % isn't thinner, sort arrow sits by the title, fractional End is coloured as shown, deleting the baseline forgets it, focus stays after delete");
  // Browser settings note on the Benchmark tab, with where to find each setting.
  await page.click("button[data-tab=bench]");
  check(await page.isVisible("#settingsNote") && !(await page.isVisible("#settingsNote ul")), "Benchmark tab shows the browser settings note, with the details folded away");
  await page.click("#settingsNote summary");
  check(/Edge, energy saver[\s\S]*JavaScript optimization[\s\S]*Lockdown Mode/.test(await page.innerText("#settingsNote ul")), "the note opens to show where the settings are");
  // Stop works, and a run gives up, when background threads never start.
  check(await page.evaluate(async () => { const W = Worker; window.Worker = class { postMessage(){} terminate(){} };
    try { const run = runBench("single"); setTimeout(() => { stopFlag = true; }, 300); const r = await Promise.race([run.then(() => "ended"), sleep(4000).then(() => "stuck")]);
      stopFlag = false; const e = await startWorkers(1, "int", { readyMs: 300 }).then(() => "", e => e.message);
      return r === "ended" && !busy && $("benchStatus").textContent === "Stopped." && /didn't start in time/.test(e); }
    finally { window.Worker = W; killWorkers(); } }), "Stop works while threads are loading, and threads that never load time out");
  // Scores left on screen after Stop survive a reload; a test that fails keeps the ones that finished.
  check(await page.evaluate(async () => { const bc = benchCpu, was = allResults(); setResults([]); lastScores = {};
    try { benchCpu = async k => { if (k === "multi") throw new Error("stopped"); return { score: 111, int: 1, float: 1, mem: 1, threads: 1 }; }; await runBench("all");
      const stopped = store.get("lastScores", {}).single.score === 111 && allResults().length === 0;
      benchCpu = async k => { if (k === "multi") throw new Error("test failure"); return { score: 222, int: 1, float: 1, mem: 1, threads: 1 }; }; await runBench("all");
      return stopped && allResults().length === 1 && allResults()[0].single.score === 222 && /finished were saved/.test($("benchStatus").textContent); }
    finally { benchCpu = bc; setResults(was); } }), "stopped scores survive a reload, and a failed run saves the tests that finished");
  // CPU + GPU on a device with no usable GPU is shown and saved as a CPU test.
  check(await page.evaluate(async () => { const ig = initGpu, was = allResults(); initGpu = async () => { gpuError = "test: no GPU"; return null; }; setResults([]);
    let during = ""; setTimeout(() => { during = $("stressStatus").textContent; }, 5000); setTimeout(() => { stopFlag = true; }, 11500);
    try { $("threads").value = 1; $("stressWhat").value = "both"; await runStress(); const t = allResults()[0].stress;
      return during.startsWith("Running CPU load") && t.what === "cpu" && t.gpuStopped === undefined && t.cpuStart > 0; }
    finally { initGpu = ig; setResults(was); } }), "CPU + GPU stress without a GPU is labelled and saved as CPU only");
  // Import messages, copy failure.
  check(await page.evaluate(async () => { const was = allResults(), mk = (n, d) => ({ type: "benchmark", date: d, device: { name: n }, single: { score: 1 } });
    const imp = async a => { await $("importRes").onchange({ target: { files: [new File([JSON.stringify(a)], "a.json")] } }); return $("resMsg").textContent; };
    try { setResults([mk("a", "2026-06-01T00:00:00.000Z")]); const same = await imp([mk("a", "2026-06-01T00:00:00Z")]);
      setResults(Array.from({ length: 300 }, (_, i) => mk("n", new Date(Date.UTC(2026, 5, 1) + i * 1e5).toISOString()))); const full = await imp([mk("old", "2020-01-01T00:00:00Z")]);
      return same === "Imported 0 results. 1 already in the list." && full.startsWith("Imported 0 results. Only the newest 300") && allResults().length === 300; }
    finally { setResults(was); } }), "import says when results were already there or didn't fit");
  check(await page.evaluate(async () => { const ex = document.execCommand; Object.defineProperty(navigator, "clipboard", { value: { writeText: () => Promise.reject(new Error("no")) }, configurable: true }); document.execCommand = () => false;
    try { await $("copyRes").onclick(); return $("resMsg").textContent.startsWith("Copy failed"); } finally { document.execCommand = ex; delete navigator.clipboard; } }), "a failed copy doesn't say Copied");
  // Export uses the local date; the theme follows the device until one is picked; the phone header stays small.
  const syd = await browser.newContext({ timezoneId: "Australia/Sydney", colorScheme: "dark", viewport: { width: 360, height: 740 } }); const sp = await syd.newPage();
  await sp.goto(page_url);
  check(await sp.evaluate(() => localDate(new Date("2026-12-22T14:08:00Z")) === "2026-12-23"), "export file name uses the local date");
  const theme = async () => { await sp.waitForTimeout(300); return sp.evaluate(() => document.documentElement.dataset.theme + "/" + getComputedStyle(document.documentElement).colorScheme); };
  const t1 = await theme(); await sp.emulateMedia({ colorScheme: "light" }); const t2 = await theme();
  await sp.click("#themeBtn"); await sp.emulateMedia({ colorScheme: "dark" }); await theme(); await sp.emulateMedia({ colorScheme: "light" }); const t3 = await theme();
  check(t1 === "dark/dark" && t2 === "light/light" && t3 === "dark/dark", "theme follows the device until one is picked");
  check(await sp.evaluate(() => document.querySelector("header").offsetHeight <= 90 && document.documentElement.scrollWidth <= innerWidth), "phone header is compact and nothing overflows sideways");
  // Phones: Run all is on the first screen, results are cards with a sort menu, and nothing overflows on any tab.
  check(await sp.evaluate(() => { const b = $("runAll").getBoundingClientRect(); return b.bottom < 400 && getComputedStyle($("stopBench")).display === "none"; }), "Run all is on a phone's first screen, and Stop is hidden until a run");
  check(await sp.evaluate(() => { const mk = (n, d, x) => Object.assign({ type: "benchmark", date: d, device: { name: n, os: "b", browser: "c" } }, x);
    setResults([mk("A", "2026-03-02T00:00:00.000Z", { single: { score: 900 }, multi: { score: 5000, threads: 8 }, ram: { read: 20, write: 10, copy: 21, latency: 120 }, gpu: { gflops: 500, gbps: 20 } }), mk("B", "2026-03-01T00:00:00.000Z", { single: { score: 1200 } }),
      { type: "stress", date: "2026-03-01T00:00:00.000Z", device: { name: "S" }, stress: { what: "both", secs: 300, cpuStart: 9000, cpuEnd: 80, gpuStart: 500, gpuEnd: 95 } }]);
    let ok = true; for (const t of ["bench", "stress", "about", "results"]) { document.querySelector(`button[data-tab=${t}]`).click(); ok = ok && document.documentElement.scrollWidth <= innerWidth; }
    const row = document.querySelector("#resTable tbody tr"), del = row.querySelector("[data-del]").getBoundingClientRect(), top = document.elementFromPoint(del.x + del.width/2, del.y + del.height/2);
    const cards = getComputedStyle(row).display === "grid" && [...row.cells].every(c => c.getBoundingClientRect().right <= innerWidth) && !!top.closest("[data-del]");
    const sel = document.querySelector("[data-sortsel=bench]"); sel.value = "single"; sel.onchange({ target: sel });
    const first = () => document.querySelector("#resTable tbody tr b").textContent; const best = first(); document.querySelector("[data-sortrev=bench]").click();
    return ok && cards && best === "B" && first() === "A"; }), "phone results are cards with working sort and delete buttons, and no tab overflows");
  await syd.close();
  // Threads really stop between tests (they answer the stop message), so one test can't slow down the next.
  check(await page.evaluate(async () => { const slow = []; stopFlag = false;
    for (const t of ["int", "mem", "read", "readjs", "write", "copy", "lat"]) { const ram = !["int", "mem"].includes(t), msg = { bytes: 32*MB, wasm: t === "read" };
      await startWorkers(2, t.replace("js", ""), ram ? { url: getRamWorkerURL(), msg, waitMs: 20000 } : {}); await sleep(150); const t0 = performance.now(); await killWorkers(); if (performance.now() - t0 > 700) slow.push(t); }
    return slow.join(); }) === "", "background threads stop promptly after every kind of test");
  // Scoring ignores brief interruptions and reports how unsteady the speed was; rounds are combined by their middle value.
  check(await page.evaluate(() => { const snaps = rates => { let c = 0; return [[{ c: 0, t: 0 }, { c: 0, t: 0 }]].concat(rates.map((x, i) => { c += x/4; return [{ c, t: (i+1)*250 }, { c: c*2, t: (i+1)*250 }]; })); };
    const even = measured(snaps(Array(12).fill(100))), hit = measured(snaps([100,100,20,100,100,100,10,100,100,100,100,30])), one = measured(snaps(Array(12).fill(100)), true);
    const m = combineRounds("ram", [{ read: 10, write: 5, copy: 7, latency: 90, mb: 512, latMB: 256 }, { read: 30, write: 6, copy: 9, latency: 80, mb: 256, latMB: 256, reduced: true }, { read: 20, write: 4, copy: 8, latency: 100, mb: 512, latMB: 256 }]);
    return Math.abs(even.rate - 300) < 0.01 && even.dip < 0.001 && Math.abs(hit.rate - 300) < 0.01 && hit.dip > 0.1 && Math.abs(one.rate - 200) < 0.01 && m.read === 20 && m.write === 5 && m.latency === 90 && m.mb === 256 && m.reduced; }),
    "scoring ignores brief interruptions, and rounds are combined by the middle value");
  check(await page.evaluate(async () => { const o = [benchCpu, benchRam, benchGpu], was = allResults(), ls = lastScores; let n = 0, g = 0; const seen = []; setResults([]);
    try { benchCpu = async k => { n++; const v = [100, 300, 200][Math.floor((n-1)/2)]; noteDip("CPU " + k, k === "multi" ? 0.3 : 0.01); seen.push(roundText); return { int: v, float: v, mem: v, score: v, threads: 1 }; };
      benchRam = async () => ({ read: 1, write: 1, copy: 1, latency: 1, mb: 1, latMB: 1, threads: 1 }); benchGpu = async () => { if (++g > 1) throw new Error("test reset"); return { gflops: 5, gbps: 5, name: "" }; };
      $("benchLen").value = "precise"; await runBench("all"); const r = allResults()[0], notes = $("benchNotes").textContent; renderResults();
      return n === 6 && g === 2 && Math.abs(r.single.score - 200) < 1e-6 && r.gpu.gflops === 5 && r.len === "precise" && r.method === METHOD && seen[5].startsWith("Round 3 of 3") && /GPU test stopped after round 1/.test(notes) && /wasn't steady during: CPU multi\./.test(notes) && $("resTable").textContent.includes("Precise") && $("benchProg").style.width === "100%"; }
    finally { [benchCpu, benchRam, benchGpu] = o; $("benchLen").value = "quick"; setResults(was); lastScores = ls; renderScores(); } }), "Precise runs three rounds, keeps the middle scores, survives a late GPU failure and says when the speed wasn't steady");
  check(await page.evaluate(() => { const d = { type: "benchmark", date: "2026-03-01T00:00:00Z", device: {}, single: { score: 5 } }; return flags(cleanResult(d))[0][0] === "older scoring" && flags(cleanResult({ ...d, method: 2 }))[0][0] === "older scoring" && flags(cleanResult({ ...d, method: 3, uneven: true }))[0][0] === "unsteady" && flags(cleanResult({ ...d, method: 3 })).length === 0; }), "results from older versions are marked");
  // Unsteady speed on one of the three CPU workloads still triggers the warning (not hidden by the other two).
  check(await page.evaluate(async () => { const bc = benchCpu, was = allResults(), ls = lastScores; setResults([]);
    try { benchCpu = async () => { noteDip("CPU single-core", 0.3, "int"); noteDip("CPU single-core", 0.01, "float"); noteDip("CPU single-core", 0.01, "mem"); return { int: 1, float: 1, mem: 1, score: 1, threads: 1 }; };
      $("benchLen").value = "quick"; await runBench("single"); const oneRound = /wasn't steady during: CPU single-core\./.test($("benchNotes").textContent);
      let r = 0; benchCpu = async () => { r++; noteDip("CPU single-core", r === 1 ? 0.3 : 0.01, "int"); noteDip("CPU single-core", 0.01, "float"); noteDip("CPU single-core", 0.01, "mem"); return { int: 1, float: 1, mem: 1, score: 1, threads: 1 }; };
      $("benchLen").value = "precise"; await runBench("single"); const oneBadOfThree = !/wasn't steady/.test($("benchNotes").textContent);
      return oneRound && oneBadOfThree; }
    finally { benchCpu = bc; $("benchLen").value = "quick"; setResults(was); lastScores = ls; renderScores(); } }), "unsteady speed on a single CPU workload is reported, while one bad round out of three in Precise is ignored");
  // Undo puts back a deleted result, including its place as baseline, refreshes Benchmark scores, and receives focus when a table empties.
  check(await page.evaluate(() => { const was = allResults(), ls = lastScores, mk = (n, d) => ({ type: "benchmark", date: d, device: { name: n, os: "b", browser: "c" }, single: { score: 900 } });
    try { lastScores = { single: { score: 1800 } }; document.querySelector("button[data-tab=results]").click(); setResults([mk("A", "2026-03-02T00:00:00.000Z")]); setBaseline("2026-03-02T00:00:00.000Z|A"); renderResults();
      document.querySelector('[data-del="0"]').click(); const focusUndo = document.activeElement === $("undoDel");
      document.querySelector("button[data-tab=bench]").click(); const noRel = !document.querySelector("#scoreGrid .rel");
      $("undoDel").click(); const gotRel = !!document.querySelector("#scoreGrid .rel");
      return focusUndo && noRel && gotRel && allResults().length === 1 && baselineKey.endsWith("|A") && !$("toast").classList.contains("on"); }
    finally { setBaseline(""); setResults(was); lastScores = ls; renderResults(); renderScores(); } }), "Undo restores a deleted result and its baseline, receives focus on an empty table, and refreshes Benchmark scores");
  // Header theme button doesn't overlap nav buttons on narrow windows (560-600 px); null JSON import and early GPU crash summary work cleanly; Copy as text includes Quick/Precise.
  const mid = await browser.newPage({ viewport: { width: 580, height: 700 } });
  await mid.goto(page_url); const overlaps = [];
  for (let w = 320; w <= 900; w += 20) { await mid.setViewportSize({ width: w, height: 700 });   // where it happens depends on the font, so try them all
    if (await mid.evaluate(() => { const tb = $("themeBtn").getBoundingClientRect();
      return document.documentElement.scrollWidth > innerWidth || [...document.querySelectorAll("#nav button")].some(b => { const r = b.getBoundingClientRect(); return !(tb.right <= r.left || tb.left >= r.right || tb.bottom <= r.top || tb.top >= r.bottom); }); })) overlaps.push(w); }
  check(overlaps.length === 0, "theme button never overlaps the tabs and nothing overflows, 320-900 px" + (overlaps.length ? ": " + overlaps.join() : ""));
  await mid.close();
  check(await page.evaluate(async () => { await $("importRes").onchange({ target: { files: [new File(["null"], "null.json")] } }); return $("resMsg").textContent === "Could not read that file: not a results file"; }), "importing JSON null reports a clean error");
  check(await page.evaluate(() => { stress = { cpu: Array(15).fill(100), gpu: Array(5).fill(100), gpuErr: "GPU load stopped: test", elapsed: 15, dur: 0, what: "both" };
    stressSummary(true); return $("stressGrid").textContent.includes("stopped (see above)"); }), "early GPU crash (<10 s) still shows GPU stopped in stress summary");
  check(await page.evaluate(async () => { const was = allResults(); let copied = ""; Object.defineProperty(navigator, "clipboard", { value: { writeText: async t => { copied = t; } }, configurable: true });
    try { setResults([{ type: "benchmark", method: 3, len: "precise", date: "2026-03-01T00:00:00.000Z", device: { name: "P", os: "Linux", browser: "Chrome 1" }, single: { score: 1000 } }]); await $("copyRes").onclick(); return copied.includes("benchmark (Precise)"); }
    finally { setResults(was); delete navigator.clipboard; } }), "Copy as text includes Quick/Precise mode");
  // Renaming a saved result: Enter saves, Escape cancels, clicking elsewhere saves without losing the click, and the baseline follows the name.
  check(await page.evaluate(async () => { const was = allResults(), mk = (n, d) => ({ type: "benchmark", method: 3, date: d, device: { name: n, os: "b", browser: "c" }, single: { score: 900 } });
    try { document.querySelector("button[data-tab=results]").click(); setResults([mk("", "2026-03-02T00:00:00.000Z"), mk("B", "2026-03-01T00:00:00.000Z")]); setBaseline("2026-03-02T00:00:00.000Z|"); renderResults();
      const edit = (i, v, key) => { document.querySelector(`#resTable [data-ren="${i}"]`).click(); const inp = document.querySelector(".devhead input"); inp.value = v; if (key) inp.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true })); return inp; };
      edit(0, "  <i id=inj3>Laptop ", "Enter"); const a = allResults()[0].device.name === "<i id=inj3>Laptop" && !document.getElementById("inj3") && baselineKey.endsWith("|<i id=inj3>Laptop") && $("baseNote").textContent.includes("Laptop") && document.activeElement.dataset.ren === "0";
      edit(1, "zzz", "Escape"); const b = allResults()[1].device.name === "B" && !document.querySelector(".devhead input");
      edit(1, "C"); document.activeElement.blur(); const c = allResults()[1].device.name === "C" && document.querySelectorAll("#resTable tbody tr")[1].cells[0].textContent.startsWith("C");
      const inp = edit(1, "D"); saveResult(mk("new", "")); const kept = inp.isConnected; inp.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true })); const all = allResults(), d = kept && all.length === 3 && all[2].device.name === "D" && all[0].device.name !== "D" && document.querySelectorAll("#resTable tbody tr").length === 3;
      await $("importRes").onchange({ target: { files: [new File([JSON.stringify([mk("B", "2026-03-01T00:00:00.000Z")])], "a.json")] } }); return a && b && c && d && allResults().length === 3; }
    finally { setBaseline(""); setResults(was); renderResults(); } }), "saved results can be renamed safely, and the baseline and imports still recognise them");
  // Real clicks while renaming: a button on the same row still works although the row changes width, and a device-name sort is kept.
  { const rp = await browser.newPage({ viewport: { width: 1100, height: 800 } }); await rp.goto(page_url);
    await rp.evaluate(() => { const mk = (n, d) => ({ type: "benchmark", method: 3, date: d, device: { name: n, os: "b", browser: "c" }, single: { score: 900 } });
      document.querySelector("button[data-tab=results]").click(); setResults([mk("Work laptop", "2026-03-02T00:00:00.000Z"), mk("PC", "2026-03-01T00:00:00.000Z")]); renderResults(); });
    await rp.click('#resTable [data-ren="1"]'); const bb = await rp.locator("#resTable tbody tr:nth-child(2) .basebtn").boundingBox();
    await rp.mouse.move(bb.x + bb.width/2, bb.y + bb.height/2); await rp.mouse.down(); await rp.waitForTimeout(80); await rp.mouse.up();
    const same = await rp.evaluate(() => baselineKey.endsWith("|PC") && !document.querySelector(".devhead input"));
    await rp.click('#resTable [data-ren="1"]'); await rp.keyboard.type("P2"); await rp.click("#resTable tbody tr:nth-child(1) [data-del]");
    const other = await rp.evaluate(() => allResults().map(r => r.device.name).join() === "P2"); await rp.click("#undoDel");
    await rp.click('[data-sort="bench:device"]'); await rp.click('#resTable [data-ren="1"]'); await rp.keyboard.type("Zed"); await rp.keyboard.press("Enter");
    const order = await rp.evaluate(() => [...document.querySelectorAll("#resTable tbody b")].map(b => b.textContent).join() + "|" + document.activeElement.dataset.ren);
    // Saving the name can redraw the table (sorted by device, or a test finished meanwhile); the click must still reach the right row.
    const rerr = []; rp.on("pageerror", e => rerr.push(String(e))); const names = () => rp.evaluate(() => allResults().map(r => r.device.name).join());
    const reset = sort => rp.evaluate(sort => { const mk = (n, d) => ({ type: "benchmark", method: 3, date: d, device: { name: n, os: "b", browser: "c" }, single: { score: 900 } });
      hideUndo(); setBaseline(""); resSort.bench = { key: sort, dir: sort === "device" ? 1 : -1 }; setResults([mk("Work laptop", "2026-03-02T00:00:00.000Z"), mk("PC", "2026-03-01T00:00:00.000Z")]); renderResults(); }, sort);
    const redraw = [];
    await reset("device"); await rp.click('#resTable [data-ren="1"]'); await rp.keyboard.type("Zed"); await rp.click('#resTable [data-del="0"]'); redraw.push(await names() === "Zed");
    await reset("device"); await rp.click('#resTable [data-ren="1"]'); await rp.keyboard.type("Zed"); await rp.click('#resTable [data-ren="0"]'); redraw.push(await rp.evaluate(() => renaming && document.activeElement.value === "Work laptop")); await rp.keyboard.press("Escape");
    await reset("date"); await rp.click('#resTable [data-ren="0"]'); await rp.evaluate(() => saveResult({ type: "benchmark", method: 3, single: { score: 1234 } })); await rp.click('#resTable tbody tr:nth-child(2) [data-del]'); redraw.push(await names() === ",Work laptop");
    check(redraw.every(Boolean) && rerr.length === 0, "a click still reaches the right row when saving a name redraws the table" + (rerr.length ? ": " + rerr.join(" | ") : redraw.every(Boolean) ? "" : ": " + redraw));
    check(same && other && order === "Work laptop,Zed|1", "clicks land while renaming, and the list stays sorted by device" + (same && other ? "" : " " + [same, other, order])); await rp.close(); }
  // The latency chain visits every line exactly once, taking only one line per 512 bytes on each visit to an area (or prefetching makes it read low).
  check(await page.evaluate(() => { const src = RAM_WORKER_SRC, a = src.indexOf("const WIN=32768"), z = src.indexOf("for(let i=0;i<lines;i++) a[perm"); const perm = new Function("lines", "noMem", "d", src.slice(a, z) + " return perm;")(98304);
    const seen = new Uint8Array(98304); let clash = 0; perm.forEach(x => seen[x]++);
    for (let k = 0; k < perm.length; k += 4096) clash += 4096 - new Set([...perm.subarray(k, k + 4096)].map(x => x >> 3)).size;   // one visit to one 2 MB area
    return seen.every(x => x === 1) && clash === 0; }), "latency test visits every line once, and only one line per 512 bytes on each visit to an area");
  // CPU and GPU sharing a power limit (seen on a Core Ultra X7 358H): the graph fits the faster GPU, and the verdict explains the shift.
  check(await page.evaluate(() => { document.querySelector("button[data-tab=stress]").click(); stress = { cpu: Array(20).fill(100).concat(Array(40).fill(74)), gpu: Array(20).fill(50).concat(Array(40).fill(102)), elapsed: 60, dur: 60, what: "both" };
    const ys = [], lt = CanvasRenderingContext2D.prototype.lineTo, ft = CanvasRenderingContext2D.prototype.fillText, labels = []; CanvasRenderingContext2D.prototype.lineTo = function(x, y){ ys.push(y); return lt.call(this, x, y); }; CanvasRenderingContext2D.prototype.fillText = function(t, ...a){ labels.push(t); return ft.call(this, t, ...a); };
    try { drawStress(); } finally { CanvasRenderingContext2D.prototype.lineTo = lt; CanvasRenderingContext2D.prototype.fillText = ft; }
    const t = stressSummary(true).map(n => n[1]).join(" "); return labels.includes("220%") && labels.includes("100% start") && Math.min(...ys) > 5 && /moved power from the CPU to the GPU/.test(t) && /GPU sped up to 204%/.test(t) && !/held 204%/.test(t) && !/clear sign/.test(t); }),
    "stress test explains power moving from CPU to GPU, and the graph fits speeds above 120%");
  // A test that failed doesn't mark the rest of the result as unsteady.
  check(await page.evaluate(async () => { const o = [benchCpu, benchRam, benchGpu], was = allResults(), ls = lastScores; setResults([]);
    try { benchCpu = async () => ({ int: 1, float: 1, mem: 1, score: 1, threads: 1 }); benchGpu = async () => ({ gflops: 5, gbps: 5, name: "" }); benchRam = async () => { noteDip("RAM read speed", 0.3); throw new Error("test"); };
      $("benchLen").value = "quick"; await runBench("all"); return allResults()[0].uneven === undefined && !/wasn't steady/.test($("benchNotes").textContent); }
    finally { [benchCpu, benchRam, benchGpu] = o; setResults(was); lastScores = ls; renderScores(); } }), "a failed test doesn't mark the rest of the result as unsteady");
  // Software graphics is noted on the stress test and the device info; boxes hold their place until there's a figure.
  check(await page.evaluate(() => { stress = { cpu: [1,1], gpu: [1,1], elapsed: 2, dur: 60, what: "both" }; stressSummary(false); const live = $("stressGrid").textContent.match(/measuring/g).length === 2;
    stress = { cpu: [], gpu: Array(60).fill(5), elapsed: 60, dur: 60, what: "gpu", gpuSoft: true }; const notes = stressSummary(true).some(n => /ran in software/.test(n[1]));
    const c = cleanResult({ type: "stress", date: "2026-03-01T00:00:00Z", device: {}, stress: { what: "gpu", secs: 60, gpuSoft: true } }); return live && notes && flags(c).map(f => f[0]).join() === "software graphics"; }), "stress test marks software graphics and shows it's measuring at first");
  if (hasGpu) check(await page.evaluate(() => $("devInfo").textContent.includes("(software)")), "This device says when graphics run in software");
  // Latency: a stalled thread doesn't throw away the others' readings, and a failed second pass keeps the first.
  check(await page.evaluate(async () => { const c = [0, 0], snaps = [[{ c: 0, t: 0 }, { c: 0, t: 0 }]]; let t1 = 0; for (let k = 1; k <= 10; k++) { c[0] += 25; if (k % 3 === 0) { c[1] += 15; t1 = k*250; } snaps.push([{ c: c[0], t: k*250 }, { c: c[1], t: t1 }]); }
    const rt = runRamTest, th = $("threads").value; let lats = 0; $("threads").value = 8; stopFlag = false;
    try { runRamTest = async (n, t) => { if (t === "lat" && ++lats > 1) { const e = new Error("no memory"); e.alloc = true; throw e; } return { rate: 1e7, dip: 0, bytes: 64*MB, reduced: false, slow: false }; };
      const r = await benchRam(0, 1); return Math.abs(measured(snaps, true).rate - 100) < 0.01 && lats === 2 && r.latency === 100; }
    finally { runRamTest = rt; $("threads").value = th; } }), "latency survives a stalled thread and a second pass that can't get memory");
  // Scores say what they mean, and compare with the baseline once there is one.
  check(await page.evaluate(() => { const was = allResults(), ls = lastScores; try { lastScores = { single: { score: 1930 }, ram: { read: 40, latency: 60 } }; setResults([{ type: "benchmark", date: "2026-03-01T00:00:00.000Z", device: { name: "<i id=inj2>Base" }, single: { score: 965 }, ram: { read: 20, latency: 120 } }]);
      setBaseline(""); renderScores(); const a = $("scoreGrid").textContent.includes("1.9× the reference core"); setBaseline("2026-03-01T00:00:00.000Z|<i id=inj2>Base"); renderScores();
      const p = [...document.querySelectorAll("#scoreGrid .rel")].map(e => e.textContent).join(); return a && p === "200%,200%,200%" && !document.getElementById("inj2"); }
    finally { setBaseline(""); setResults(was); lastScores = ls; renderScores(); } }), "scores compare with the reference core, or with the baseline if one is set");
  // The stress graph zooms in only when nothing fell below 50%, and says so.
  check(await page.evaluate(() => { document.querySelector("button[data-tab=stress]").click(); const at = v => { stress = { cpu: Array(40).fill(100).concat(Array(20).fill(v)), gpu: [], elapsed: 60, dur: 60, what: "cpu" }; drawStress(); return $("chartScale").textContent; };
    const mild = at(90), deep = at(30); stressSummary(true); const end = $("stressGrid").textContent.includes("CPU at end"); stressSummary(false); return mild.includes("starts at 50%") && deep === "" && end && $("stressGrid").textContent.includes("CPU now"); }), "stress graph zooms in for mild drops and shows the full scale for deep ones");
  // Warning marks survive saving and importing, and software graphics is recognised (this test browser uses it).
  check(await page.evaluate(() => { const c = cleanResult({ type: "benchmark", date: "2026-03-01T00:00:00Z", device: {}, method: 3, slow: true, hidden: true, single: { score: 5 }, ram: { read: 5, latency: 9, reduced: true, slowRead: true }, gpu: { gflops: 1, gbps: 1, soft: true } });
    const bad = cleanResult({ type: "benchmark", date: "2026-03-01T00:00:00Z", device: {}, method: 3, slow: "<b>", single: { score: 5 } });
    return flags(c).map(f => f[0]).join() === "tab was hidden,slow browser,software graphics,smaller RAM block,slow RAM read" && flags(bad).length === 0; }), "saved results keep their warning marks");
  if (hasGpu) check(scores.gpu.soft === true, "software graphics is recognised");
  // Slow mode: not flagged normally; flagged, warned about and saved when JavaScript optimisation is off.
  check(await page.evaluate(() => { slowJs = null; return checkSlowJs() === false && $("slowWarn").style.display === "none"; }), "a normal browser isn't reported as slow");
  const slowB = await chromium.launch({ executablePath: process.env.CHROME_PATH || "/usr/bin/google-chrome", args: ["--js-flags=--disable-optimizing-compilers"] });
  try { const p = await slowB.newPage(); await p.goto(page_url); await p.waitForTimeout(1500);
    check(await p.isVisible("#slowWarn"), "slow mode warning shows when JavaScript optimisation is off");
    await p.evaluate(async () => { benchCpu = async () => ({ score: 40, int: 30, float: 70, mem: 40, threads: 1 }); await runBench("single"); });
    check(await p.evaluate(() => allResults()[0].slow === true && $("benchNotes").textContent.includes("far too low")), "a slow mode result is marked when saved");
  } finally { await slowB.close(); }
  check(errors.length === 0, "no page errors" + (errors.length ? ": " + errors.join(" | ") : ""));
  check(requests.length === 0, "no network requests" + (requests.length ? ": " + requests.join(", ") : ""));

  // Web version: serve the site the way GitHub Pages does (page as index.html plus web/*) under
  // /silicon-sprint/, check it installs its offline copy, then reload with the network off.
  const types = { ".html": "text/html", ".js": "text/javascript", ".webmanifest": "application/manifest+json", ".png": "image/png" };
  let pageMarker = "";
  const server = createServer((req, res) => {
    let path = decodeURIComponent(new URL(req.url, "http://x").pathname);
    if (!path.startsWith("/silicon-sprint/")) { res.writeHead(404); return res.end(); }
    path = path.slice("/silicon-sprint/".length) || "index.html";
    const file = path === "index.html" ? resolve("silicon-sprint.html") : join(resolve("web"), normalize(path));
    if (!file.startsWith(resolve("web")) && file !== resolve("silicon-sprint.html") || !existsSync(file)) { res.writeHead(404); return res.end(); }
    let body = readFileSync(file);
    if (path === "index.html" && pageMarker) body = body.toString("utf8").replace("</title>", pageMarker + "</title>");
    res.writeHead(200, { "content-type": types[extname(file)] || "application/octet-stream" }); res.end(body);
  });
  await new Promise(r => server.listen(0, "127.0.0.1", r));
  const site = `http://localhost:${server.address().port}/silicon-sprint/`;
  const ctx = await browser.newContext();
  const web = await ctx.newPage(); const webErrors = [];
  web.on("pageerror", e => webErrors.push(String(e)));
  try {
    await web.goto(site);
    const ready = await web.evaluate(() => navigator.serviceWorker.ready.then(() => true));
    check(ready, "web version installs its offline copy");
    const manifestOk = await web.evaluate(async () => { const l = document.querySelector('link[rel=manifest]'); return !!l && (await (await fetch(l.href)).json()).name === "Silicon Sprint"; });
    check(manifestOk, "web version has an app manifest");
    pageMarker = " UPDATED";
    await web.reload(); await web.waitForTimeout(500);   // visit /silicon-sprint/ online so both ./ and ./index.html refresh
    await ctx.setOffline(true);
    await web.goto(site + "index.html");
    check((await web.title()).includes("UPDATED") && await web.isVisible("#runAll"), "web version opens offline with the updated copy at both ./ and ./index.html");
    check(webErrors.length === 0, "no page errors in the web version" + (webErrors.length ? ": " + webErrors.join(" | ") : ""));
  } finally { await ctx.close(); server.close(); }
} catch (e) {
  failures.push("crashed: " + e.message); console.log("FAIL crashed: " + e.message);
} finally {
  await browser.close();
}
if (failures.length) { console.log(`\n${failures.length} check(s) failed`); process.exit(1); }
console.log("\nAll checks passed");
