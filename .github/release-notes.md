<!-- Changes for the next release (version not set yet). Turn this into the release notes when releasing. -->
### New since 1.0.0
- RAM test: read, write and copy speed (GB/s) using every thread on a memory block far larger than the CPU cache, and random-access latency (nanoseconds). Included in **Run all**, or run it alone with the new **RAM** button. CPU and GPU scores are unchanged, so older results still compare.
- Scores are grouped into Processor, Memory and Graphics rows.
- Benchmark length labels updated for the longer Run all (about 45 s Quick, 75 s Standard).
- Fixed: with browser storage blocked (private browsing), importing results or deleting one result didn't stick for the visit.
- Online version: the offline copy now only ever answers from its own cache.

## Silicon Sprint 1.0.0

**Use it online:** [noelchan127.github.io/silicon-sprint](https://noelchan127.github.io/silicon-sprint/). It works offline after your first visit, and your browser can install it as an app.

**Or download** **silicon-sprint-v1.0.0.html** below, save it anywhere and double-click it to open it in your browser (Chrome or Edge recommended). It works fully offline.

### What's in it
- CPU single-core and multi-core benchmark (whole-number maths, decimal maths and memory access)
- GPU compute (GFLOPS) and memory copy (GB/s) benchmark using WebGPU
- CPU, GPU or combined stress test for 1 to 60 minutes, with a live graph that shows throttling
- Saved results with export, import and copy-as-text for comparing devices
- Light and dark themes (follows your device's setting until you pick one)
- Warns before you close the tab during a test, and checks for problems with imported results files
