# Daily Bluesky capture

The GitHub Actions workflow `bluesky-stewardship.yml` captures and processes Jay
Rosen's public Bluesky feed daily at 18:47 UTC. It is the archive's only scheduled
ingestion. It runs in the existing FIFO release queue with full-site deployments
and record submissions, and it does not depend on officejawn being online.

[Actions runs](https://github.com/jamditis/rosen-frontend/actions/workflows/bluesky-stewardship.yml)
show capture outcomes. Work is tracked in the
[Rosen Archive stewardship project](https://github.com/users/jamditis/projects/4) and
[handoff issue #812](https://github.com/jamditis/rosen-frontend/issues/812).

## Admission and preservation

The collector uses Jay's fixed DID `did:plc:3t37x6vfigdzzp2gjcfnzlz4`, the public
AppView API, and `posts_with_replies`. It checks the public API's robots policy,
allows only the fixed feed and context endpoints, and disables redirects. It
retries transient network errors, 429, and transient server errors within bounded
limits. A 401, 403, policy denial, invalid payload, incomplete pagination, or
invalid author identity fails before canonical rows are written.

Each capture exhausts the feed within explicit page and item bounds. It starts
with a 90-day overlap before the newest canonical Bluesky source timestamp and
deduplicates by source URI. Reposts and other authors' posts are excluded. Original
CSV bytes and IDs are preserved; new IDs are assigned in source-time order.
Raw API snapshots, context, hashes, and the decision report stay in the runner's
private temporary directory. This capture does not preserve attached media bytes
or full conversations. Longer-term source preservation remains separate work.

Admission is conservative and deterministic. A substantive Jay-authored post must
meet text and taxonomy thresholds. Replies and quote posts also require verified
context. Titles and summaries derive from Jay's own text; context identifies the
source relationship without copying another author's commentary into Jay's record.
Acknowledgments and uncertain cases remain context-only with `verified: FALSE`.
They cannot become standalone records. This path uses no remote language-model API
and does not invent entities or graph assertions. Manual batches can add reviewed
editorial summaries and literal entity mentions separately.

Posts with empty source text also remain context-only. Their notes record the
empty-text reason, source URI, CID, and source-record hash. They keep empty text,
summary, and taxonomy fields with `verified: FALSE`. The source payload stays in
the batch snapshot; this does not verify or preserve the attached media bytes.

The 90-day window also repairs older omissions. The October 14 audit found 43 Jay
source posts from July 22 through August 18 that were still absent from canonical
data. The public API walk uses the same fixed endpoint and complete cursor checks.

The publisher rebuilds public JSON, lexical indexes, analytics, feeds, and graph
artifacts. A generated thread exception is added only when its members and reply
chain match the canonical source rows. Existing graph holds remain in force.
New text-thread containers omit media-only or unsupported source branches and
their descendants. The remaining connected text must still contain at least
three posts and one admitted member. Excluded posts keep their source rows and
standalone admission state; an existing text thread keeps its stable ID.
Semantic vectors use the local `Xenova/bge-small-en-v1.5` model in
`frontend/vendor/semantic/v1/`, with no Hugging Face Hub download. Checksummed,
unchanged inputs reuse their vectors; new or changed inputs are encoded locally.
The incremental social build loads the model only when a record's text changed.
The release number, module imports, service worker, and data cache advance together.

## Publication contract

The publisher tests the complete generated release before pushing explicit data
and version paths to `main` through the existing GitHub App. It never pushes onto
a moved main branch. When main moves before the push, it fetches the new head,
resets the checkout to it, captures the sources again, and reruns every build and
test gate once before pushing. It skips that retry, and the run fails as
`stale_remote_head`, when main moves a second time or the new commits change the
package manifests or lockfiles, the LFS settings, anything under `.github/`, or
`scripts/bump-version.mjs`.

The workflow does not transfer files to pressthink.org. GitHub Pages updates on
the push to `main`. The new records reach pressthink.org at the next `deploy.yml`
run, on its Friday 09:17 UTC schedule or by manual dispatch; see the
[release procedure](../../DEPLOYMENT.md#release-procedure). A run with no new
records changes nothing.

## Alerts and recovery

The [archive health watcher](../setup/archive-health-watcher.md) on officejawn
pages Joe when https://pressthink.org/j/rosen-archive/ does not answer 200, or
when `bluesky-stewardship.yml` has had no successful run on main for seven days.
A problem must appear on two consecutive hourly checks. It pages once and sends
one recovery message. A failed run alone does not page; check the Actions run
list for failures.

For an incident, inspect the linked Actions run and re-run the publisher after
fixing the recorded cause. The release queue prevents overlap with ordinary
full-site deployment. A dry-run dispatch captures and tests without changing
main. Do not work around robots, authentication, or source policy failures.

To pause scheduled ingestion, remove its cron schedule in reviewed source.
Preserve the canonical CSVs. Do not delete them as a recovery shortcut.

```sh
gh workflow run bluesky-stewardship.yml --repo jamditis/rosen-frontend --ref main -f dry_run=false
python3 -m pytest backend/tests/test_bluesky_batch_update.py
npm test
```
