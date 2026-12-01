# Lessons

## Wiki scaffolds need contracts, not only screens

When adding a public knowledge feature, ship the data contract, validation tests, threat model, and moderation gates with the UI scaffold. A read-only page that renders seed data is not enough if dangling links, unsafe reference URLs, unknown slugs, or deployment-fragile links can slip through.

## Check known access before requesting more

When a later PressThink task appears to need broader access, inventory the
existing account's effective permissions first. Do not assume access is absent,
and do not treat a broad credential as authority for unrelated work. Keep every
Rosen archive automation pinned to `j/rosen-archive` or its required child.

## Ask through the question tool, not prose

When Joe's input or attention is needed, ask with the AskUserQuestion tool.
It notifies his phone; a question written only in chat prose is missed.

## Stack pull requests

When a session produces several independent changes, open them as stacked
pull requests (each branch based on the previous one) so CI does not rerun
from scratch after every merge.

## A fresh cloud clone is shallow and has LFS pointers

Before trusting `npm test` in a cloud session, run `git fetch --unshallow`
and `git lfs pull`. Without them eight provenance, census, and model-asset
tests fail for reasons that have nothing to do with the change. Node's
built-in fetch also ignores HTTPS_PROXY; run model downloads such as
`npm run build-embeddings` with `NODE_USE_ENV_PROXY=1`.

## Stamp the census after every generator

`npm run census:stewardship` records the input commit. Any generator that
runs after it (the export, embeddings, or
`scripts/refresh-social-release-artifacts.mjs`) makes it stale, and
`validate` fails in CI even though a local run before the commit passed.
Run the census last, on committed inputs, and commit it on its own.

## Run the preview audit before a frontend push

CI runs only on pull requests into `main`, so a stacked branch gets its
first audit when the stack reaches the bottom PR. Run the routes a change
touches locally first:
`PREVIEW_AUDIT_CHROMIUM_PATH=/opt/pw-browsers/chromium-1243/chrome-linux64/chrome PREVIEW_AUDIT_ROUTES=... PREVIEW_AUDIT_VIEWPORT=tablet npm run preview:audit`.
Two limits apply. The desktop shell fails any control under 44 by 44 px.
CI measures layout shift several times higher than a local run (1.70
against 0.41 on the same route), so a route near its budget in CI can
pass locally and still fail there. Check the route's last CI value before
changing card or chip sizes.

## Check for a merged PR before redoing an issue

An issue can stay open after a PR that said "Refs" instead of "Fixes"
finished it (#861 and #929). Search merged PRs for the issue number
before assigning work.

## Merge stacked PRs by moving base branches

GitHub refuses the merge API and auto-merge for any PR it sees as part of a
stack ("Merging stacked PRs via this endpoint is not supported"). To merge
the upper PRs, push the top head to each base branch in turn, top down,
after checking that each base is an ancestor of it. GitHub then marks each
PR merged. The bottom PR into main still needs Joe's merge in the web UI,
so ask through the question tool once its checks are green.

## Codex reviews a PR only when it opens

Pushing a fix does not start a new Codex review. Verify the fix with a test
before merging, because no second automated pass will look at it.

## Validate a new row before reserving its ID

`record_id_sequence.reserve` advances the high-water mark at once. Build and
check the whole row (all 38 columns) first, then reserve. If a run stops after
the reservation, reuse that reserved ID instead of reserving again.

## Never use `git commit -a` in a cloud clone

After `git lfs pull`, the unattributed dissertation PDF shows as modified.
`commit -a` sweeps it in. Stage paths by name and leave `archived/` out.

## Try the old PressThink host before Wayback

Wayback resets every connection from cloud sessions. Many old posts are still
served at `http://archive.pressthink.org/...` over plain HTTP. Those pages are
ISO-8859-1 with Windows-1252 quotes, so decode them as `windows-1252`.

## Strip HTML to a fixed point

CodeQL fails a pull request on a single regex pass that removes tags. Repeat
the strip until nothing changes, keep `&lt;` and `&gt;` encoded, and refuse
output that still holds an angle bracket.

## Stack one pull request per issue, and use no Fable subagents

Joe asked for this on 2026-12-01. Give each issue its own branch, based on the
branch before it, and open each pull request against that base. Do not pile
several issues into one pull request. Do not spawn subagents on the Fable model.

## Keep stacking; do not stop when one pull request is ready

Joe merges and deploys. When a pull request is green, start the next issue on a
branch stacked on it. Report at the end, not after each pull request.

## Wait for the top PR's checks before the waterfall

Checks attach to a commit, not to a PR. Before fast-forwarding the stack's
branches to the top head, wait until every check on that head has finished
green. The bottom PR then shows green at once, and Joe can merge it in the web
UI without waiting for a second full CI run. The merge API still refuses the
bottom PR of a stack, so that last click is Joe's.
