# AGENTS.md

Static GitHub Pages site (`.nojekyll`) comparing Eurostat EU-27 salaries. Keep it zero-build: plain HTML, CSS, vanilla ES modules (`js/`), and vendored `assets/vendor/d3.v7.min.js`. Do not introduce bundlers, frameworks, or npm dependencies.

## Data & Logic Invariants
- Never hand-edit `data/eu-salaries.json`; regenerate via `python3 scripts/fetch-eurostat.py`. When updating dataset years, also update year text and footnotes in `index.html` and `README.md`.
- Preserve the Eurostat `EL` → `gr` flag mapping and strict ranking priority (`adjustedNet` > `net` > `gross`), with at least one metric toggle always active.

## UI & Styling Conventions
- Theming uses `<meta name="color-scheme">` + CSS `light-dark()` with `@supports not` fallbacks and two-state system-revert in `js/app.js`; do not replace with `data-theme` classes or drop fallbacks.
- Keep hero and section subtitles (`.lead-summary`, `.section-subtitle`) full-width—do not add `max-width` `ch` caps.
- Keep `js/chart-ranking.js` in stacked-row layout below `580px` (full-width bars, untruncated country names, segmented EU-avg line) and avoid `.nice()` upper-bound axis padding.

## Verification
- Preview via `python3 -m http.server` (`file://` breaks `fetch("data/eu-salaries.json")`).
- For UI or chart edits, verify desktop (`1440×900`) and mobile (`390×844`) in light and dark themes with zero new console errors.
