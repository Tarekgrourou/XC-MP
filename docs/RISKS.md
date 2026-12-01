# Tracked risks

| ID | Risk | Status | Re-check |
|---|---|---|---|
| R-01 | **Scroll under CPU pressure.** With 4× CPU throttle, All Music scrolling at 3,000–8,000 px/s dropped 16–28 % of frames until CSS containment brought it to about 2 %. That is a single run on generated rows; real data may differ (cover-art cells, longer strings, more mixed scripts, rows coming from Rust over IPC rather than a worker). | Mitigated (Stage 2, `contain: content`). Open until re-measured. | After Stage 3: re-run `npm run bench:webview -- --rates 1,4` against the real SQLite library at 100k rows. Fail if any 4× scroll phase is above 5 % frames over 16.7 ms or has long frames. |
