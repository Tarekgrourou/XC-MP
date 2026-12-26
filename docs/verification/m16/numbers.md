# M16 · Songs on the shared list: numbers

2026-12-26, library of 99,946 tracks, window 1920 × 1079. Old and new list are in **one** program (`42fc3f6`), run in turn, one app at a time. `scripts/bench-webview.mjs --exe … --only scroll`. The other programs on the computer (browser, Claude) stayed open.

p95 is the median over the runs; the mean is over all runs. In ms.

## Scrolling, CPU slowed 4x
| Flat | Old p95 | New p95 | Old mean | New mean | 1.3-Q p95 | 1.3-Q mean |
|---|---|---|---|---|---|---|
| Runs | 10 | 10 | 10 | 10 | 5 | 5 |
| 1,000 px/s | 16.8 | 16.8 | 17.22 | 17.08 | 16.8 | 17.18 |
| 3,000 px/s | 33.3 | 33.3 | 18.71 | 18.57 | 33.3 | 18.47 |
| 8,000 px/s | 33.4 | 33.3 | 20.31 | 19.76 | 33.4 | 19.81 |
| Flings | 16.9 | 16.9 | 17.93 | 17.92 | 17.0 | 18.13 |

| Grouped (5 runs each) | Old p95 | New p95 | Old mean | New mean |
|---|---|---|---|---|
| 1,000 px/s | 16.8 | 16.8 | 17.14 | 17.53 |
| 3,000 px/s | 33.2 | 33.3 | 18.21 | 19.23 |
| 8,000 px/s | 33.4 | 33.4 | 19.49 | 20.07 |
| Flings | 16.9 | 16.9 | 17.64 | 18.27 |

**The stop rule** (Tek, 2026-12-26, with these numbers: remove the old list). The plan said: five runs each, and stop if the new list's median p95 is a frame or more worse. After the first five flat runs the flings were: new 33.4, 33.3, 16.8, 16.9, 33.3 (median **33.3**); old 33.4, 33.4, 17.0, 16.9, 16.8 (median **17.0**). That meets the rule. The mean frame was level (new 18.03, old 18.11), so five more runs each were added **after seeing this**; over all ten the medians are equal. Grouped means are 2 to 6 % higher on the new list. Round 5 was slow for both lists, more so for the new one; over rounds 1 to 4 the difference is about 2.5 % at 3,000 px/s and under 1 % at the other speeds.

## Scrolling, normal speed
p95 16.8 to 16.9 and mean 16.7 for every list, speed and view: no late frames to speak of.

## Jumps, sort, filter (normal speed, 3 runs each)
| | Old | New |
|---|---|---|
| Jump to a filled screen, median of p95 | 59.6 | 56.8 |
| Sort by a column, not cached | 33 to 116 | 33 to 67 |
| Sort by a column, cached | 33 to 50 | 33 to 50 |
| Filter, key to paint | 32 to 100 | 33 to 46 |

## R-01
1.3.0 was recorded as about one frame slower at p95 than 1.3-Q at 4x. Measured side by side here, 1.3-Q, the 1.3.0 list and the new list have the same medians. The difference did not come back. The first two rounds were slower for all three programs, so the state of the computer moves p95 by a frame or more.
