# Silicon Sprint: notes for AI agents

Read this first, whichever AI tool you are (Claude, Codex, Gemini, etc.). `CLAUDE.md` and `GEMINI.md` only point here. Keep it up to date when how the repo is built, tested or released changes. `README.md` is for people.

## Working with the owner
- The owner reviews results, not code. Make the changes, test them, push them and report back in plain language; don't ask him to run commands, edit files, merge or tag.
- Several AIs may work on this repo and review each other. Keep commits small and clearly described.
- Commit as `Noel Chan <noelchan127@users.noreply.github.com>`, plus any attribution trailer your tool requires.

## What it is
- One self-contained page, `silicon-sprint.html`: CPU single/multi-core benchmark, RAM bandwidth and latency benchmark, WebGPU compute and memory-copy benchmark, and a CPU/GPU stress test with a live throttling graph. No build step.
- It must run fully offline when opened from disk (file://). It must never load anything from the internet or use network APIs (fetch, XMLHttpRequest, WebSocket, etc.). Links to the repo and the GitHub Pages site are allowed.
- Web version: GitHub Pages serves the latest release's page as `index.html` plus everything in `web/` (offline service worker `sw.js`, `manifest.webmanifest`, icons). The page adds the manifest and registers the service worker only over https or localhost, so the downloaded file is unaffected. `sw.js` is the one place allowed to use `fetch`, and only for same-origin requests within `/silicon-sprint/`; it must only touch caches named `silicon-sprint-*`, because the owner's other apps share the noelchan127.github.io origin. Bump `CACHE` in `sw.js` if you change which files it stores. The favicon is an inline SVG in the page; the PNG icons were rendered from the same design.
- CPU work runs in Web Workers created from a Blob URL (works from file://). Workers report a running count plus their own timestamp; rates are computed per worker between snapshots. Don't go back to counting messages on the main thread: that skews results at the window edges.
- RAM test uses its own worker script (`RAM_WORKER_SRC`) through the same `startWorkers`/`runCpu` timing. `startWorkers` stops a test at once if a thread reports an error or crashes after start-up (`meter.error`), and throws if threads don't load (`readyMs`, 30 s) or report (`waitMs`) in time; Stop works during both.
  - Bandwidth: each thread streams its own block (512 MB total by default; 256/128 MB when `navigator.deviceMemory` is low, or on phones/tablets that don't report it, since iOS may reload a tab that asks for too much). If allocation fails the per-thread block is halved and retried, stopping when it can't get smaller (2 MB a thread, or 32 MB in all). Read uses a tiny embedded WebAssembly SIMD routine (`RAM_WASM_B64`, source `tests/ram.wat`; rebuild with the `wabt` npm package and paste the new base64 if you change it), because a JS loop only reaches about half the per-thread speed of native code. Only the read test allocates WebAssembly memory; if that fails, the thread falls back to the JS loop and reports mode "js", and the result is flagged `slowRead`. Write is `fill` and copy is `set` (both as fast as or faster than WebAssembly in testing); copy counts read + write bytes. Blocks are filled once first so the pages are really committed.
  - Latency: a random cycle through a 256 MB block, one 64-byte line per step, with jumps kept inside 2 MB areas (areas visited in random order) so address-translation misses don't dominate (fully random jumps read 2-3x too high). It runs on 1 thread, then, if there are at least 4 threads, on min(4, threads/2) threads at once, each with its share of the block; the fastest thread counts (`best` option). A lone thread isn't slowed by the others (several chasing at once on a small CPU read 30%+ high), and the multi-thread pass catches Windows putting the lone thread on an E/LP-E core. Checked against a native C pointer chase: the JS latency loop matches native within run-to-run noise, so don't move it to WebAssembly; what's left versus tools like AIDA64 is 4 KB pages (browsers can't use large pages) and, on some Windows PCs, VBS/Core isolation.
  - RAM figures are raw GB/s and ns, not scaled scores. `ramTestHooks` exists only for `tests/smoke.mjs` (simulated low memory and crashing threads).
- GPU work keeps two batches queued (`pump`) so the GPU never idles; dispatches are tuned to about 30 ms to stay well under Windows driver timeouts. Create the GPU device only when a GPU test starts.
- Scores: about 1000 per CPU test = one core of the reference machine (`SCALE` constants). Changing workloads or `SCALE` breaks comparison with older results: note it in the release notes.
- Browser settings note (`#settingsNote`, Benchmark tab): measured in Chrome 159 with Settings > "JavaScript optimization & security" blocked, single-core integer/float/memory fell from about 1040/1340/980 to 31/71/39 on the web version. RAM write, copy and latency barely change; RAM read stays normal with only the optimisers off, but falls to about 1 GB/s if all JIT and WebAssembly are off. In that test the site-wide setting didn't affect the page opened from file://. The energy-saver effect wasn't measured (no way to in headless Chrome). Setting paths in the note come from Microsoft and Chrome documentation; recheck them now and then.
- A per-core-type (P/E/LP-E) "core scan" was tried and removed because a web page can't control which core runs a thread, so results were unreliable. Don't re-add it without a native helper.
- Browser storage keys use the prefix `ocgb_` (from the old name). Keep it, or saved results are lost.
- Results tab (since 1.2.0): two tables, Benchmarks (one column per figure, grouped Processor/Memory/Graphics, best per column in green) and Stress tests (start speed and End % per CPU/GPU, coloured at 93%/85% by the rounded figure, grey under 45 s, "stopped" if the GPU failed). Column definitions are `BENCH_COLS`/`SORT_KEYS`.
  - Sorting: clicking a heading sorts (best first, again to reverse); missing figures always last; ties newest first. Stored as `ocgb_resSort`.
  - Baseline: the **Set baseline** button beside a device name compares every other benchmark with it (% of baseline; latency inverted so >100% is always better). Identified by date + device name, kept in memory (`baselineKey`, works with storage blocked) and stored as `ocgb_baseline`; cleared when that result is deleted.
  - Delete buttons carry the result's position in the saved list (`data-del`), not the row's position, so they stay correct after sorting. After a redraw, keyboard focus is put back on the pressed button.
  - Number/date formatting uses the shared `NUM_FMT`/`DATE_FMT`/`TIME_FMT` formatters; creating one per cell made 300 results slow to draw.
  - Storage full or blocked: `setResults` falls back to `memResults` (`resultsInMemory`) and goes back to browser storage once a save succeeds.
- Saved and imported results go through `cleanResult`, which rebuilds each record from known fields. Anything shown in the Results table must come from a cleaned record and go through `esc`; if you add a field to results, add it to `cleanResult` too. The page may be served from the shared noelchan127.github.io origin, so treat imported files as untrusted.

## Making a change
1. Edit `silicon-sprint.html`.
2. Check it the way CI does (`.github/workflows/release.yml`): the "check" job (no external `src`/`href`/`url()`/`@import`, no network APIs, inline script passes `node --check`) and the "smoke" job, a browser test that opens the page from file:// in headless Chrome and runs a quick benchmark, stress test and a doctored results import, then serves it like GitHub Pages and checks it reloads with the network off. Run it with `npm install --no-save playwright-core@1.65.2 && node tests/smoke.mjs` (set `CHROME_PATH` if Chrome isn't at `/usr/bin/google-chrome`). When you add a feature or fix a bug, add a check for it to `tests/smoke.mjs`.
3. **Don't change the version** for ordinary changes. Note them in `.github/release-notes.md` for the next release.
4. Push to `main`. Pushes only run checks; they never release.

## Releasing (only when the owner explicitly says so)
- Bump the version in all five places, which CI checks match: `VERSION`, the `<meta name="app-version">` tag, the header (`>vX.Y.Z<`), the About section (`>X.Y.Z<`), and `.github/release-notes.md` (must mention the version).
- Push to `main`, then run the "Check and release" workflow manually on `main` with **release** ticked (`gh api repos/noelchan127/silicon-sprint/actions/workflows/release.yml/dispatches -f ref=main -f 'inputs[release]=true'`). It publishes release `v<VERSION>` (asset `silicon-sprint-v<VERSION>.html`) if it doesn't exist yet, then puts that release's page and the `web/` files from the release's commit on GitHub Pages at https://noelchan127.github.io/silicon-sprint/.
- Agent sessions can't push tags or use the releases API; the workflow does both.
- Check the run succeeded and the release has the file, then tell the owner.

## README screenshots
- `docs/screenshots/*.png` are made from example data by `docs/screenshots/make-screenshots.mjs` (see its header for how to run it). Regenerate them when the Benchmark, Stress test or Results tab looks noticeably different, and keep the README's note that they show example results.

## Gotchas
- If the release run's **pages** job fails (e.g. "Fetching artifact metadata failed"), don't use "re-run failed jobs": the retry finds two `github-pages` artifacts and fails again. Start a fresh "Check and release" run with release ticked instead; it skips the existing release and only redeploys the site.
- Use `gh api` (REST) rather than GraphQL `gh` commands, which may be blocked in agent sessions.
- GitHub Pages is set to "GitHub Actions" as its source (Settings → Pages). Leave it that way.
