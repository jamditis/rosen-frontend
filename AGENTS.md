# Repository guidelines

This guide is derived from `CLAUDE.md`. Keep `CLAUDE.md` as the detailed
source of truth and update this file when agent-facing workflow changes.

## Project overview

Jay Rosen's Internet Archive is a zero-build static site for the public
archive of Jay Rosen's work, critiques, teaching, and dissertation materials.
Production runs at `https://pressthink.org/j/rosen-archive/`.

The production frontend uses React 18, HTM, sql.js, Lucide React, native ES
modules, and pre-built Tailwind CSS. Do not introduce Webpack, Vite, JSX, or a
production build step.

## Bug-fixing workflow

When fixing bugs:

1. Write a failing test that reproduces the bug.
2. Implement the smallest fix that makes the test pass.
3. Run the targeted test, then the relevant broader test command.
4. Only claim the bug is fixed after verification passes.

## Issue selection

Some issues are tracked for human visibility only and are not engineering tasks.

- Enumerate candidate work with `gh issue list --search 'is:open -label:"do-not-automate"'` so these issues never enter selection. Skip any `do-not-automate` issue you reach another way.
- Never select, work on, or open a pull request against a `do-not-automate` issue, and never change its state.
- These issues also open with a "DO NOT AUTOMATE" banner in the body. If you have already opened one, stop and move on.

## Commits and attribution

- Do not add AI attribution to commits, pull requests, issues, documentation, or code. The repository's `.claude/settings.json` disables Claude Code session links and generated-by text; do not reintroduce them manually.
- Do not add `Co-authored-by` trailers, including trailers for Joe's aliases.
- Before committing in every worktree and agent session, set `user.name` to `Joe Amditis` and `user.email` to `6799804+jamditis@users.noreply.github.com`.

## Making-of narrative interview

The personal story of how the archive was built is interview material, not
something to draft or infer from the existing page.

- When Joe asks to begin, continue, or reconstruct that story, read `docs/narrative/INTERVIEW_GUIDE.md` in full before asking questions or editing prose. It holds the question bank, verification protocol, sensitive-claim boundaries, and editorial approval gates.
- Treat `features/making-of/index.html` as a provisional draft, not as approved first-person testimony.
- Never deploy the making-of page or lift its deployment hold without Joe's explicit publication approval.

## Key commands

```bash
python3 -m http.server 8000
npm install
npm test
npm run test:data
npm run test:pipeline
npm run test:frontend
npm run preview
npm run preview:audit
node data/export-archive-data.js
```

`npm run preview` serves the static bundle at `http://127.0.0.1:8000/` for a
production-fidelity preview. It binds to loopback by default. Override the port
with `PREVIEW_PORT=8765 npm run preview`; override the bind address with
`PREVIEW_HOST=0.0.0.0 npm run preview` only when LAN access is intentional.

`npm run preview:audit` starts the preview server, walks key routes at mobile
and desktop viewports, runs `axe-core` for WCAG 2.1 AA, and writes
`preview-audit-results/axe-report.html` plus per-route screenshots. It also
measures layout shift per route and checks it against the budgets in
`scripts/layout-shift-budgets.js`. It exits non-zero if violations or budget
regressions are found, and CI runs it through
`.github/workflows/layout-shift-budget.yml`.

On a machine whose browser cannot reach the CDN, run
`node scripts/mirror-audit-modules.js` first and audit with
`PREVIEW_AUDIT_MODULE_CACHE=1`. Without it the app never mounts and only the
standalone pages are measured.

Backend pipeline work lives in `backend/` and uses Poetry:

```bash
cd backend
poetry install
poetry run playwright install
# Stage repository-root csv/urls_to_scrape.csv and
# csv/archive_records-public.csv before this command.
poetry run python src/rosen_scraper/workflow.py
```

The workflow reads local CSV files. Export the current `urls_to_scrape` and
`final` Google Sheets tabs to those paths before a live run. For a checkout-only
test, copy the tracked `data/urls_to_scrape.csv` and
`data/archive_records-public.csv` snapshots into repository-root `csv/` first.

## Structure

- `index.html` is the site entry point and import map.
- `frontend/` contains the main React/HTM app.
- `frontend/components/` contains UI components and shared primitives.
- `frontend/services/` contains routing, archive loading, and SQLite services.
- `data/` contains source CSVs, generated JSON, and export scripts.
- `dissertation/` contains standalone dissertation presentation tools.
- `features/` contains standalone feature pages.
- `backend/` contains the Python scraping and data pipeline.
- `tests/` contains Node test files.
- `archived/` is reference-only legacy code. Do not modify it unless explicitly requested.

## Frontend conventions

- Use HTM tagged templates, not JSX.
- Import `html` from the versioned local `html.js` path.
- Keep every `.js` import versioned with the current `?v=` query string from `index.html`.
- Match the existing design system: `Special Elite` display type, `Roboto Mono` body type, warm paper background, paper texture, and category colors from `frontend/constants.js`.
- Use sentence case in UI text, comments, and documentation.
- Standalone pages belong under `dissertation/` or `features/`, each in its own subdirectory with an `index.html`.

## Data and content rules

- Source archive records live in `data/archive_records-public.csv`.
- Regenerate JSON with `node data/export-archive-data.js` after data changes.
- If CSV structure changes, update `data/export-archive-data.js` in the same change.
- Dissertation quotes and attributions in `frontend/components/dissertationData.js` are verified content. Do not modify, paraphrase, or fabricate them.
- Large binaries (dissertation PDFs, semantic search model and runtime) are plain git files. Do not use Git LFS.
- Treat unusually low yearly record counts as recovery leads. Compare years and
  source coverage, then search source archives and captures before concluding
  that Jay Rosen published less.
- Preserve newspapers.com PDF provenance during extraction. Keep source-page
  identity, page boundaries, OCR confidence, and manual verification separate
  from the canonical archive row until the evidence packet is approved.

## Deployment notes

Read the [release procedure](DEPLOYMENT.md#release-procedure) before a release
or deployment diagnosis. Merges to `main` deploy GitHub Pages automatically;
the established PressThink workflow has its own trigger and live verification.

Production deploys by certificate-verified FTPS to
`pressthink.org/j/rosen-archive/`.

When deployment files change:

1. Regenerate JSON if data changed.
2. Bump the version in lockstep across `index.html`, `version.json`, every relevant `?v=` import string, and `frontend/sw.js` `CACHE_VERSION`. The service worker caches static JS and CSS under exact versioned request URLs and drops old cache namespaces when a release activates, except the newest previous static cache, which it keeps until the windows open at activation have closed. Both version markers are required so returning visitors cannot mix module releases.
3. Upload dependencies before release entry points. For a full manual bundle,
   preserve the order produced by `backend/scripts/deploy_full_site.py`: assets
   and data first; standalone pages and record shells next; then root
   `index.html`, `frontend/sw.js`, root `sw.js`, and `version.json` last.
4. Do not upload CSVs, backup files, screenshots, or the whole repo.

## Known project constraints

- `archive.pressthink.org` intentionally uses `http://` for affected records because the subdomain has a TLS certificate issue.
- Bluesky outbound links use `bsky.app`, not `embed.bsky.app`; the embed host returns placeholder/404 pages when opened directly.
- Browser `localStorage` caching is disabled because the live data set can exceed storage limits.
- Social/thread records may have generic titles until content-based title generation is implemented.

## Long-running agent work

- Let long CLI-agent jobs run in the background while local work continues. Check
  them at roughly ten-minute checkpoints instead of polling or narrating every
  minute.
- Use `kimi-code/kimi-for-coding` (K2.7 Coding) for data verification and
  adversarial review by default. Keep concurrency at one until a reviewed
  checkpoint explicitly approves a larger batch. Use K3 only when K2.7 cannot
  handle a specific task.
- Kimi prompt mode rejects both `--auto` and `--yolo`. For a non-interactive
  `--prompt` run, omit those flags and put the read-only or write boundary in
  the prompt itself.
- Keep interactive or authenticated browser retrieval and access-policy
  decisions with the primary agent. CLI reviewers may analyze captured
  evidence, but they must not bypass browser or network controls.
- For sources that resist normal fetching or scraping, use Firecrawl or
  computer use as a fallback. Prefer direct primary-source extraction when it
  works.
