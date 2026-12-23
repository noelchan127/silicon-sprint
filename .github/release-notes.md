## Next release (not released yet; merge into the new version's notes and remove this heading and the 1.2.0 notes when releasing)

**Please run your benchmarks again.** Earlier versions could score too low, and older saved results are now marked "older scoring" (see Fixed below).

### New
- **Precise mode (about 4 minutes):** runs every test three times and keeps the middle result, for the most repeatable figures.
- The page tells you if the speed wasn't steady during a test and marks the saved result, and Quick and Precise results are labelled.
- **Slow browser warning:** if the browser's JavaScript optimisation is turned off (a security setting that can cut CPU scores by 90% or more), the page warns you before you run anything.
- **Warning marks on saved results:** results are marked if the browser was in slow mode, the GPU test ran in software, the RAM test used a smaller block or slower method, or the tab was hidden.
- **Scores mean something:** CPU scores show how they compare with the reference core, or every figure compares with your baseline if you've set one.
- **Undo** after deleting a result.
- **Rename** a saved result: click the pencil beside its name.
- Benchmark tab: a list of browser settings that can change scores, with where to find each one.

### Improved
- Benchmark tab reorganised: Run all and the scores come first, single tests are on their own row, and Stop only appears during a run.
- On phones and narrow windows, results are shown as cards with a sort menu instead of a wide table.
- Stress test: the graph zooms in on 50-120% for mild drops (and says so), the verdict is above the graph, and there's one clear safety note.
- The "running on battery" warning also shows on the Benchmark tab.
- Results: a star marks the best of each figure, so green now only means "better than the baseline".
- New look: logo in the header, a colour each for CPU, RAM and GPU, a sun/moon theme button, a quieter Delete all button, and easier-to-read button and text colours.
- The stress test also warns if the graphics load runs in software, shows that it's measuring at the start, and clears the previous run straight away. "This device" says when graphics run in software.
- Stress test: when the CPU slows down because the device gives its power to the GPU (common on laptops), or the other way round, the page now explains that instead of calling it throttling. The graph also fits speeds well above the start, and timed tests end on time.
- About: links first, with the technical details folded away.
- The header is much smaller on phones, and no longer stays pinned on short (landscape) screens.
- Menus, scroll bars and other browser-drawn parts now match the dark theme.
- The theme switches with your device while the page is open, until you pick one.
- Import says how many results were already in the list, and when older ones don't fit (the newest 300 are kept).
- About: updated the list of browsers that support the GPU tests.

### Fixed
- **Multi-core and RAM scores were too low.** Chrome keeps a stopped background thread running for about 2 seconds, so each test overlapped the next. Threads now stop fully before the next test starts. With this and the steadier scoring below, multi-core and RAM speeds came out about 30-60% higher in Quick mode and 10-15% higher in Standard on our test machine.
- **Scores vary less between runs.** Tests are scored from many short readings, ignoring the slower half, so brief interruptions matter much less. Single-core is tried on two fresh threads, which helps on processors with performance and efficiency cores. The progress bar also uses less processor and graphics time.
- **RAM latency read too low.** The processor could fetch some of the memory in advance, hiding part of the delay. Expect noticeably higher (more realistic) figures than before.
- RAM latency is also more reliable: one stalled thread no longer affects the others' readings, and running short of memory partway keeps the figure already measured.
- CPU + GPU stress tests on devices where the GPU can't start were labelled and saved as CPU + GPU. They're now shown and saved as CPU.
- Stop did nothing, and the page could stay stuck, if the browser never finished starting the test's background threads.
- Scores shown after pressing Stop disappeared when the page was reloaded.
- If a CPU test failed partway through Run all, the tests that had already finished weren't saved.
- Import could say results were imported when they had been left out because the list was full.
- Export file names used the UTC date, which could be a day out.
- Copy as text could say "Copied." when copying had failed, and now includes Quick/Precise labels.
- The stress graph's time label could fall behind the real elapsed time.
- Online version: updating to a new release now keeps both the main address and `index.html` in sync in the offline cache.

The CPU, RAM speed and GPU workloads and the score scale are unchanged; only the measuring is more accurate.

---

## Silicon Sprint 1.2.0

**Use it online:** [noelchan127.github.io/silicon-sprint](https://noelchan127.github.io/silicon-sprint/). It works offline after your first visit, and your browser can install it as an app.

**Or download** **silicon-sprint-v1.2.0.html** below, save it anywhere and double-click it to open it in your browser (Chrome or Edge recommended). It works fully offline.

### New
- **Easier-to-compare results:** benchmarks and stress tests now have their own tables, with every figure in its own column, grouped into Processor, Memory and Graphics. The best figure in each column is shown in green, and stress-test end speeds are coloured green, amber or red by how much the device throttled.
- **Sorting:** click any column heading to sort by it (best first), and click again to reverse. Results missing that figure stay at the bottom, and your choice is remembered.
- **Baseline comparison:** click **Set baseline** next to any device in the Benchmarks table. Every other result then also shows each figure as a percentage of it (above 100% is better, including latency), coloured green or red when it differs by more than 5%. Click it again to stop.
- On phones, the Device column stays in view when you scroll the tables sideways.
- Stress test: "space heater mode" note, with a clear warning not to actually use it to heat a room.
- About section: link to all my apps at [noelchan127.github.io](https://noelchan127.github.io/).

Scores are measured exactly as before, so results from 1.0.0 and 1.1.0 still compare.

### Fixed
- If the GPU crashed partway through a stress test, it was reported (and saved) as heavy throttling, and a GPU-only test kept running. It now stops and says "GPU stopped".
- If the browser's storage was full, new results silently disappeared. They're now kept until the tab is closed, with a warning, and everything works normally once storage frees up.
- A result finishing while the Results tab was open didn't show until you switched tabs.
- Damaged saved scores in the browser could stop the page from starting properly.
- The "tab was hidden" warning disappeared as soon as a test finished.
- The throttling verdict and the Results colours could disagree at the boundaries (e.g. 92.6% shown as 93%). Runs under 45 seconds are no longer colour-coded, since they're too short to judge.
- Running just the GPU or RAM test on a device that can't run it said "Done." instead of "Skipped".
- A GPU reset by the system can no longer leave a test stuck waiting.
- Smaller fixes: the stress graph's time label no longer clips on long runs; iPads are recognised as iPadOS; the phone/app title bar matches the light theme; Copy as text includes stress start speeds; keyboard focus stays in place when using the Results tab; the Results tab redraws about 7 times faster with lots of saved results.
- Online version: the offline copy finishes saving reliably.

### What's in it
- CPU single-core and multi-core benchmark (whole-number maths, decimal maths and memory access)
- RAM read, write and copy speed and latency
- GPU compute (GFLOPS) and memory copy (GB/s) benchmark using WebGPU
- CPU, GPU or combined stress test for 1 to 60 minutes, with a live graph that shows throttling
- Saved results with sorting, baseline comparison, export, import and copy-as-text for comparing devices
- Light and dark themes (follows your device's setting until you pick one)
- Warns before you close the tab during a test, and checks for problems with imported results files
