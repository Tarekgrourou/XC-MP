# Build decisions

Decisions made during the build that the frozen design package and the research reports don't settle. Each one names where it lives in code.

| ID | Date | Decision | Why | Where |
|---|---|---|---|---|
| B-01 | 2026-12-01 | **Albums with an album tag but no album artist and no compilation flag are grouped by folder + album + year.** The R4 cascade becomes: (1) MusicBrainz release group id → (2) album artist + album + year → (3) compilation flag or album artist "Various Artists" → album + year → **(3b) folder + album + year** → (4) folder. | R4 doesn't cover this case. Grouping by the track artist would split a compilation tagged without TCMP / COMPILATION into one album per artist. Grouping by album + year alone would merge unrelated albums that share a common title ("Greatest Hits", "Live"). The folder is the most reliable remaining signal. | `src-tauri/src/identity.rs` (`album_identity`, key prefix `fa:`) |
| B-02 | 2026-12-01 | **A file whose tags can't be decoded at all is read with audio properties only** (title shows the file name) and grouped by its folder (cascade step 4), instead of being marked unsupported. | The audio is fine and plays; only its tags are broken. Dropping it would hide music the user has. | `src-tauri/src/tags.rs` (third parse attempt) |
| B-03 | 2026-12-01 | **Missing files are flagged, never deleted automatically.** Track ids and favorites survive rescans and reconnects. A source moved as a whole keeps its ids through S-09 "Locate…". | Requested at the Stage 3 plan. Moved or renamed single files are a v1 limitation, see RISKS R-02. | `src-tauri/src/scan.rs` |
