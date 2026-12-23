## Silicon Sprint 1.3.0

**Use it online:** [noelchan127.github.io/silicon-sprint](https://noelchan127.github.io/silicon-sprint/). It works offline after your first visit, and your browser can install it as an app.

**Or download** **silicon-sprint-v1.3.0.html** below, save it anywhere and double-click it to open it in your browser (Chrome or Edge recommended). It works fully offline.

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

### What's in it
- CPU single-core and multi-core benchmark (whole-number maths, decimal maths and memory access)
- RAM read, write and copy speed and latency
- GPU compute (GFLOPS) and memory copy (GB/s) benchmark using WebGPU
- Quick, Standard and Precise lengths
- CPU, GPU or combined stress test for 1 to 60 minutes or until you stop it, with a live graph that shows throttling
- Saved results with sorting, baseline comparison, renaming, undo, export, import and copy-as-text for comparing devices
- Warnings when browser settings, battery power or an unsteady speed could make scores unfair
- Light and dark themes (follows your device's setting until you pick one)
