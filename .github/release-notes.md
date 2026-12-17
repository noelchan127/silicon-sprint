## Silicon Sprint 1.1.0

**Use it online:** [noelchan127.github.io/silicon-sprint](https://noelchan127.github.io/silicon-sprint/). It works offline after your first visit, and your browser can install it as an app.

**Or download** **silicon-sprint-v1.1.0.html** below, save it anywhere and double-click it to open it in your browser (Chrome or Edge recommended). It works fully offline.

### New
- **RAM test:** read, write and copy speed (GB/s) using every thread on a memory block far larger than the processor's cache, and random-access latency in nanoseconds (lower is better). It's part of **Run all**, or run it on its own with the new **RAM** button.
- Scores are grouped into Processor, Memory and Graphics rows.
- **Run all** takes a little longer now: about 45 seconds on Quick and 75 seconds on Standard.

CPU and GPU scores are measured exactly as before, so results from 1.0.0 still compare.

### Fixed
- In private browsing (or with browser storage blocked), importing results or deleting one result now sticks until you close the tab.
- Online version: the offline copy only ever uses its own saved files.

### What's in it
- CPU single-core and multi-core benchmark (whole-number maths, decimal maths and memory access)
- RAM read, write and copy speed and latency
- GPU compute (GFLOPS) and memory copy (GB/s) benchmark using WebGPU
- CPU, GPU or combined stress test for 1 to 60 minutes, with a live graph that shows throttling
- Saved results with export, import and copy-as-text for comparing devices
- Light and dark themes (follows your device's setting until you pick one)
- Warns before you close the tab during a test, and checks for problems with imported results files

### For the next release
- About section: new link to all my apps at [noelchan127.github.io](https://noelchan127.github.io/)
- Results tab: benchmarks and stress tests are now in separate tables, with every figure in its own column (grouped into Processor, Memory and Graphics) so devices are easy to compare row by row. The best figure in each column is shown in green, and stress-test end speeds are coloured green, amber or red by how much the device throttled.
- Fixed: if the browser's storage was full, new results silently disappeared; they're now kept until the tab is closed, with a warning.
- Fixed: if the GPU crashed partway through a stress test, it was reported (and saved) as heavy throttling. It's now reported as "stopped".
- Fixed: a result finishing while the Results tab was open didn't show until you switched tabs.
- Fixed: damaged saved scores in the browser could stop the page from starting properly.
- Stress results under 45 seconds are no longer colour-coded, since they're too short to judge throttling.
- A GPU reset by the system can no longer leave a test stuck waiting.
- Fixed: after browser storage filled up and then freed, Delete all didn't seem to work and could bring deleted results back.
- Fixed: a GPU-only stress test kept running (forever, in "Until I stop it" mode) after the GPU stopped. It now ends with an error; in CPU + GPU mode the status says "GPU stopped" and the Results table shows "stopped".
- Fixed: the "tab was hidden" warning disappeared as soon as a test finished.
- Fixed: the throttling verdict and the Results colours could disagree at the boundaries (e.g. 92.6% shown as 93%).
- Fixed: running just the GPU or RAM test on a device that can't run it said "Done." instead of "Skipped".
- Small fixes: the stress graph's time label no longer clips on long runs; iPads are recognised as iPadOS; the phone/app title bar matches the light theme; Copy as text includes stress start speeds and the hidden-tab flag.
- Online version: the offline copy finishes saving reliably.
- Results tab: click any column heading to sort by it (best first), and click again to reverse. Results missing that figure stay at the bottom, and your choice is remembered.
- Results tab: click **Set baseline** next to any device in the Benchmarks table to compare against it (click it again to stop). Every other result then also shows each figure as a percentage of it (above 100% is better, including latency), coloured green or red when it differs by more than 5%.
- Results tab redraws about 7 times faster with lots of saved results, and keyboard focus stays on the heading or baseline button you pressed.
- Results tab small fixes: Set baseline also works in private browsing; Copy as text no longer makes it look like the CPU stopped when the GPU did; sort arrows sit beside the column name; keyboard focus stays in the table after deleting a row; clearer focus outline.
- Results tab: the Device column now comes first and stays in view when you scroll the tables sideways on a phone.
- Stress test: "(space heater mode)" added to the title, and a light-hearted note, with a clear warning not to actually use it to heat a room.
