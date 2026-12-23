# Silicon Sprint

A CPU, RAM and GPU benchmark, and a CPU and GPU stress test, that runs in any modern browser, on Windows, Android, macOS, Linux and more. Use it online, install it as an app, or download the single HTML file and run it fully offline.

- **CPU single-core and multi-core:** whole-number maths, decimal maths and memory access, run on one thread and then on every thread.
- **RAM:** read, write and copy speed (GB/s) and random-access latency (nanoseconds).
- **GPU:** compute speed (GFLOPS) and memory copy speed (GB/s), using WebGPU.
- **Stress test:** runs the CPU, the GPU or both flat out for 1 to 60 minutes, with a live graph that shows when the device slows itself down because of heat or power limits (throttling).
- **Results:** saved in your browser, in tables you can sort by any column, with the best figures starred, and as cards on phones. Results affected by a slow browser setting, software graphics or a hidden tab are marked. Pick one device as a baseline to see every other result as a percentage of it. Rename results, undo a delete, and export and import results to compare devices.

## Screenshots

The screenshots show example results.

| Benchmark | Stress test |
| --- | --- |
| ![Benchmark tab with CPU, RAM and GPU scores](docs/screenshots/benchmark.png) | ![Stress test tab with a speed graph showing mild CPU throttling](docs/screenshots/stress-test.png) |

**Results**, comparing three devices against a chosen baseline (dark and light themes):

![Results tab with benchmark and stress test tables, compared against a baseline device](docs/screenshots/results.png)

![Results tab in the light theme](docs/screenshots/results-light.png)

## Using it

**Online:** open [noelchan127.github.io/silicon-sprint](https://noelchan127.github.io/silicon-sprint/). It's always the latest release. After your first visit it also works offline, and your browser can install it as an app (Chrome or Edge: the install icon in the address bar; Android: menu → Add to home screen; iPhone: Share → Add to Home Screen).

**Offline:**

1. Download `silicon-sprint-vX.Y.Z.html` from the latest release.
2. Double-click it to open it in your browser. Chrome or Edge are recommended.
3. Close other apps, plug in laptops and phones, keep the tab visible, and press **Run all**.

Choose **Precise** (about 4 minutes) for the most repeatable figures: it runs every test three times and keeps the middle result.

Scores are relative to this tool only (higher is better, except RAM latency, where lower is better). Compare devices using the same browser with the same settings: energy-saving modes can lower scores, and security settings that turn off JavaScript optimisation can cut CPU scores by 90% or more. The page warns you if JavaScript optimisation is off, and the Benchmark tab lists where to find these settings.

## Limits of a web page

A browser can't read temperatures, clock speeds, power use or the RAM's speed and timings, and it can't choose which core runs a test. Browser code also runs slower than native programs, so the scores don't match tools like Cinebench or Geekbench, and RAM speeds come out lower and latency higher than in tools like AIDA64 (browsers can't use the large memory pages native tools do). On laptops with two graphics chips, the browser may use the built-in one; the Benchmark page shows which GPU was used.

## Releases

The version number is in `VERSION` and in the page's `app-version` tag; they must match. Every push checks the page, and also opens it in a headless browser and runs a short benchmark, stress test and results import (`tests/smoke.mjs`). Releases are published only on request, by running the "Check and release" workflow manually. That run publishes release `vX.Y.Z` with the versioned file attached (notes from `.github/release-notes.md`) and puts the release's page on GitHub Pages, together with the files in `web/` that make the online version work offline and installable.

Dependabot checks monthly for newer versions of the GitHub Actions the workflow uses and opens a pull request when there is one.

## Reporting a problem

Open an issue on this repository. To report a security problem privately, use **Security → Report a vulnerability**; see [SECURITY.md](SECURITY.md).

## Licence

Copyright © 2026 Noel Chan. Silicon Sprint is free software: you can share and modify it under the terms of the GNU General Public License, version 3 or (at your option) any later version. See [LICENSE](LICENSE). It comes with no warranty.
