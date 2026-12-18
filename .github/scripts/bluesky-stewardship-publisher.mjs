#!/usr/bin/env node

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { applyVersion } from '../../scripts/bump-version.mjs';

const SHA = /^[0-9a-f]{40}$/;
const SEMVER = /^\d+\.\d+\.\d+$/;
const MAX_REPORT_RECORDS = 1_000;
const BLUESKY_SOURCE = 'jay-rosen-bluesky';
const PRESSTHINK_SOURCE = 'pressthink-wordpress-posts';

function configuredSource() {
  const source = process.env.STEWARDSHIP_SOURCE || BLUESKY_SOURCE;
  if (![BLUESKY_SOURCE, PRESSTHINK_SOURCE].includes(source)) {
    throw new Error('Unrecognized stewardship source');
  }
  return source;
}

const RELEASE_DATA_PATHS = new Set([
  'data/archive-analytics.json',
  'data/archive-core.json',
  'data/archive-data.json',
  'data/archive-details.json',
  'data/archive-entities.json',
  'data/archive-embeddings.bin',
  'data/archive-embeddings.json',
  'data/archive_records-public.csv',
  'data/record-id-sequence.json',
  'data/thread-id-tombstones.json',
  'data/extracted_entities.csv',
  'data/extracted_relationships.csv',
  'data/archive-social-embeddings.bin',
  'data/archive-social-embeddings-build.json',
  'data/archive-social-embeddings.json',
  'data/graph-validation-holds.json',
  'data/relationship-adjacency-manifest.json',
  'data/relationship-review-report.json',
  'data/relationship-type-registry.json',
  'data/search-index.json',
  'data/social-search-index.json',
  'data/social_posts.csv',
  'preservation/pressthink/versions.jsonl',
]);

function text(value) {
  return value == null ? '' : String(value).trim();
}

export function run(root, command, args, options = {}) {
  return execFileSync(command, args, {
    cwd: root,
    encoding: options.encoding ?? 'utf8',
    stdio: options.stdio ?? 'inherit',
    maxBuffer: 64 * 1024 * 1024,
  });
}

function git(root, args) {
  return text(run(root, 'git', args, { stdio: ['ignore', 'pipe', 'inherit'] }));
}

function gitRaw(root, args) {
  return run(root, 'git', args, { stdio: ['ignore', 'pipe', 'inherit'] });
}

function readJson(filePath) {
  return JSON.parse(fs.readFileSync(filePath, 'utf8'));
}

function writeJson(filePath, value) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, `${JSON.stringify(value, null, 2)}\n`, { mode: 0o600 });
}

function safeIso(value, fallback) {
  const candidate = text(value) || fallback;
  const timestamp = Date.parse(candidate);
  if (Number.isNaN(timestamp)) {
    throw new Error(`invalid capture timestamp: ${candidate || '(empty)'}`);
  }
  return new Date(timestamp).toISOString();
}

function articleReport(report) { return report?.pressthink; }

function validateReport(report) {
  if (!report || report.schema_version !== 1 || !report.counts || !report.canonical) {
    throw new Error('Bluesky batch report does not match schema version 1');
  }
  for (const key of ['captured', 'admitted', 'context_only']) {
    if (!Number.isSafeInteger(report.counts[key]) || report.counts[key] < 0) {
      throw new Error(`Bluesky batch report has invalid ${key} count`);
    }
  }
  if (report.counts.admitted + report.counts.context_only !== report.counts.captured) {
    throw new Error('Bluesky batch report decision counts do not add up');
  }
  if (!Number.isSafeInteger(report.canonical.rows_appended) || report.canonical.rows_appended < 0) {
    throw new Error('Bluesky batch report has invalid rows_appended count');
  }
  if (!Array.isArray(report.decisions)) throw new Error('Bluesky batch report has no decisions array');
  if (report.decisions.length > MAX_REPORT_RECORDS) {
    throw new Error(`Bluesky batch report exceeds the ${MAX_REPORT_RECORDS}-record safety bound`);
  }
  if (report.decisions.length !== report.counts.captured) {
    throw new Error('Bluesky batch report decision rows do not match the captured count');
  }
  if (report.decisions.some((decision) => !['admit', 'context_only'].includes(decision.decision))) {
    throw new Error('Bluesky batch report has an invalid decision');
  }
  if (articleReport(report)) {
    const source = articleReport(report);
    for (const name of ['captured', 'added', 'updated', 'versions_added']) {
      if (!Number.isSafeInteger(source[name]) || source[name] < 0 || source[name] > 2_000) {
        throw new Error(`PressThink batch report has invalid ${name}`);
      }
    }
    if (source.reservations_advanced !== undefined && typeof source.reservations_advanced !== 'boolean') {
      throw new Error('PressThink reservation change state is invalid');
    }
    if (source.changed !== Boolean(source.added || source.updated || source.versions_added || source.reservations_advanced)) {
      throw new Error('PressThink batch report change state is inconsistent');
    }
  }
  return report;
}

function incrementPatch(version) {
  if (!SEMVER.test(version)) throw new Error(`release version is not semver: ${version}`);
  const [major, minor, patchVersion] = version.split('.').map(Number);
  return `${major}.${minor}.${patchVersion + 1}`;
}

function incrementDataCache(root) {
  const versionPath = path.join(root, 'version.json');
  const cachePath = path.join(root, 'frontend/services/cacheConfig.js');
  const version = readJson(versionPath);
  const match = /^v(\d+)$/.exec(text(version.cache_version));
  if (!match) throw new Error(`invalid data cache version: ${version.cache_version}`);
  const next = `v${Number(match[1]) + 1}`;
  const before = fs.readFileSync(cachePath, 'utf8');
  let after = before.replace(
    /export const CACHE_VERSION = 'v\d+';/,
    `export const CACHE_VERSION = '${next}';`,
  );
  after = after.replace(
    /\/\/ v\d+:.*\n(?:\/\/ .*\n)?/,
    `// ${next}: Archive payload changes require fresh client-side data caches.\n`,
  );
  if (after === before) throw new Error('frontend data cache version marker was not found');
  version.cache_version = next;
  fs.writeFileSync(versionPath, `${JSON.stringify(version, null, 2)}\n`);
  fs.writeFileSync(cachePath, after);
  return ['version.json', 'frontend/services/cacheConfig.js'];
}

function isReleaseDataPath(file) {
  return RELEASE_DATA_PATHS.has(file)
    || /^data\/relationship-adjacency-[0-9a-f]\.json$/.test(file)
    || file.startsWith('data/feeds/');
}

export function changedPaths(root) {
  const entries = gitRaw(root, ['status', '--porcelain=v1', '--untracked-files=all', '-z']).split('\0');
  const paths = [];
  for (let index = 0; index < entries.length; index += 1) {
    const entry = entries[index];
    if (!entry) continue;
    if (entry.length < 4 || entry[2] !== ' ') {
      throw new Error('git status returned an invalid porcelain record');
    }
    const status = entry.slice(0, 2);
    const file = entry.slice(3);
    if (status.includes('R') || status.includes('C')) {
      throw new Error(`publication does not allow renamed or copied paths: ${file}`);
    }
    paths.push(file);
  }
  return paths;
}

export function releasePaths(root, browserPaths) {
  const allowed = new Set(browserPaths);
  for (const file of changedPaths(root)) {
    if (!allowed.has(file) && !isReleaseDataPath(file)) {
      throw new Error(`publication changed an unapproved path: ${file}`);
    }
  }
  const toStage = [...new Set([...browserPaths, ...RELEASE_DATA_PATHS])]
    .filter((file) => fs.existsSync(path.join(root, file)))
    .filter((file) => git(root, ['status', '--porcelain=v1', '--', file]));
  const feedPaths = changedPaths(root).filter((file) => file.startsWith('data/feeds/'));
  const adjacencyPaths = changedPaths(root).filter((file) => /^data\/relationship-adjacency-[0-9a-f]\.json$/.test(file));
  const explicitPaths = [...new Set([...toStage, ...feedPaths, ...adjacencyPaths])].sort();
  if (explicitPaths.length === 0) throw new Error('publication produced no release changes');
  return explicitPaths;
}

export function stageReleaseCommit(root, browserPaths) {
  const explicitPaths = releasePaths(root, browserPaths);
  run(root, 'git', ['add', '--', ...explicitPaths]);
  run(root, 'git', ['commit', '-m', 'data: publish source stewardship update']);
}

export function stageCensusCommit(root) {
  const censusPaths = ['data/stewardship-census.json', 'data/stewardship-census.md'];
  const changes = changedPaths(root);
  const nonCensus = changes.filter((file) => !censusPaths.includes(file));
  if (nonCensus.length > 0) {
    throw new Error(`census changed an unapproved path: ${nonCensus.join(', ')}`);
  }
  if (changes.length > 0) {
    run(root, 'git', ['add', '--', ...censusPaths]);
    run(root, 'git', ['commit', '-m', 'docs: refresh stewardship census']);
  }
}

function configureJoeIdentity(root) {
  run(root, 'git', ['config', 'user.name', 'Joe Amditis']);
  run(root, 'git', ['config', 'user.email', '6799804+jamditis@users.noreply.github.com']);
}

function statePaths() {
  const temporaryRoot = process.env.RUNNER_TEMP;
  if (!temporaryRoot || !path.isAbsolute(temporaryRoot)) {
    throw new Error('RUNNER_TEMP must be an absolute path');
  }
  return {
    temporaryRoot,
    reportPath: path.join(temporaryRoot, 'bluesky-batch-report.json'),
    pressThinkReportPath: path.join(temporaryRoot, 'pressthink-batch-report.json'),
    snapshotDir: path.join(temporaryRoot, 'bluesky-source-snapshot'),
    baselinePath: path.join(temporaryRoot, 'archive-data-baseline.json'),
  };
}

function output(name, value) {
  if (!process.env.GITHUB_OUTPUT) return;
  fs.appendFileSync(process.env.GITHUB_OUTPUT, `${name}=${value}\n`);
}

function emptyReport(now) {
  return {
    schema_version: 1,
    captured_at: now,
    newest_source_time: null,
    counts: { captured: 0, admitted: 0, context_only: 0 },
    canonical: { rows_appended: 0 },
    decisions: [],
  };
}

function initialState(root) {
  return {
    phase: 'initialized',
    startCommit: git(root, ['rev-parse', 'HEAD']),
    canonicalCommit: git(root, ['rev-parse', 'HEAD']),
    releaseVersion: readJson(path.join(root, 'version.json')).version,
    report: emptyReport(new Date().toISOString()),
    errorClass: null,
  };
}

function emitPreparationOutputs(state, emit) {
  emit('mode', state.phase);
  emit('canonical_commit', state.canonicalCommit);
  emit('error_class', state.errorClass || '');
}

/** The preparation state machine used directly by the CLI and its regression tests. */
export function runPreparation({
  dryRun,
  state,
  capture,
  publishChangedRelease,
  emit = () => {},
  rebaseOntoRemoteHead,
}) {
  let retried = false;
  while (true) {
    try {
      return prepareOnce({ dryRun, state, capture, publishChangedRelease, emit });
    } catch (error) {
      // When main moves under a tested candidate, nothing has been pushed. Rebuild
      // the candidate from a fresh capture on the new head and run every gate
      // again, once. A second move, or a head that cannot be rebuilt safely, fails.
      if (dryRun || retried || error.errorClass !== 'stale_remote_head' || !rebaseOntoRemoteHead) {
        state.phase = dryRun ? 'dry_run_failed' : 'failed';
        state.errorClass = text(error.errorClass) || (dryRun ? 'dry_run_failed' : 'prepare_failed');
        emitPreparationOutputs(state, emit);
        throw error;
      }
      retried = true;
      try {
        rebaseOntoRemoteHead();
      } catch (rebaseError) {
        state.phase = 'failed';
        state.errorClass = text(rebaseError.errorClass) || 'prepare_failed';
        emitPreparationOutputs(state, emit);
        throw rebaseError;
      }
    }
  }
}

// Capture commits to main only. pressthink.org is written by deploy.yml alone.
function prepareOnce({ dryRun, state, capture, publishChangedRelease, emit }) {
  const report = validateReport(capture());
  state.report = report;

  if (dryRun) {
    state.phase = 'dry_run';
  } else if (report.canonical.rows_appended === 0 && !articleReport(report)?.changed) {
    state.phase = 'no_change';
  } else {
    const release = publishChangedRelease(report);
    state.phase = 'pushed';
    state.canonicalCommit = release.canonicalCommit;
    state.releaseVersion = release.releaseVersion;
  }

  state.errorClass = null;
  emitPreparationOutputs(state, emit);
  return state;
}

function captureBatch(root, paths, dryRun) {
  if (git(root, ['status', '--porcelain'])) throw new Error('starting checkout is not clean');
  fs.copyFileSync(path.join(root, 'data/archive-data.json'), paths.baselinePath);
  if (configuredSource() === PRESSTHINK_SOURCE) {
    const args = ['backend/scripts/pressthink_batch_update.py', '--report', paths.pressThinkReportPath];
    if (dryRun) args.push('--dry-run');
    run(root, 'python', args);
    if (!dryRun) {
      run(root, 'python', ['backend/scripts/pressthink_authorship.py', paths.pressThinkReportPath]);
    }
    const report = { ...emptyReport(new Date().toISOString()), pressthink: readJson(paths.pressThinkReportPath) };
    writeJson(paths.reportPath, report);
    return report;
  }
  const adapterArgs = [
    'backend/scripts/bluesky_batch_update.py',
    '--report', paths.reportPath,
    '--snapshot-dir', paths.snapshotDir,
    '--overlap-hours', '2160',
  ];
  if (dryRun) adapterArgs.push('--dry-run');
  run(root, 'python', adapterArgs);
  return readJson(paths.reportPath);
}

function assertRemoteHeadUnchanged(root, startCommit, gitCommand = git) {
  gitCommand(root, ['fetch', 'origin', 'main']);
  if (gitCommand(root, ['rev-parse', 'origin/main']) !== startCommit) {
    const error = new Error('origin/main moved after the tested checkout');
    error.errorClass = 'stale_remote_head';
    throw error;
  }
}

// A retry runs this already-loaded publisher, the modules it imports and the
// installed dependencies against the new head. If main changed any of them, the
// retry would test something other than what a fresh run would, so it is
// refused. Keep the module paths in step with this file's local imports.
export const RETRY_UNSAFE_PATH = /^(?:package(?:-lock)?\.json$|backend\/(?:poetry\.lock|pyproject\.toml)$|\.gitattributes$|\.lfsconfig$|\.github\/|scripts\/bump-version\.mjs$)/;

function moveAside(file) {
  if (!fs.existsSync(file)) return;
  let attempt = 1;
  while (fs.existsSync(`${file}.stale-${attempt}`)) attempt += 1;
  fs.renameSync(file, `${file}.stale-${attempt}`);
}

/**
 * Reset a checkout whose candidate went stale onto the new origin/main, so the
 * whole candidate can be captured, built and tested again from that head.
 */
export function rebaseOntoRemoteHead(root, paths, state, {
  execute = run,
  gitCommand = git,
} = {}) {
  const refuse = (message) => {
    const error = new Error(message);
    error.errorClass = 'stale_remote_head';
    return error;
  };
  gitCommand(root, ['fetch', 'origin', 'main']);
  const newHead = gitCommand(root, ['rev-parse', 'origin/main']);
  if (!SHA.test(newHead)) throw refuse('origin/main did not resolve to a commit');
  try {
    gitCommand(root, ['merge-base', '--is-ancestor', state.startCommit, newHead]);
  } catch {
    throw refuse('origin/main no longer contains the tested start commit');
  }
  const changed = gitCommand(root, ['diff', '--name-only', '--no-renames', state.startCommit, newHead])
    .split('\n').map(text).filter(Boolean);
  const unsafe = changed.filter((file) => RETRY_UNSAFE_PATH.test(file));
  if (unsafe.length > 0) {
    throw refuse(`origin/main moved with release tooling changes, not retrying: ${unsafe.join(', ')}`);
  }

  console.log(`origin/main moved to ${newHead}; rebuilding the candidate there once.`);
  gitCommand(root, ['reset', '--hard', newHead]);
  gitCommand(root, ['clean', '-fd']);
  execute(root, 'git', ['lfs', 'pull']);
  if (gitCommand(root, ['status', '--porcelain'])) {
    throw refuse('the checkout is not clean after moving to the new origin/main');
  }
  // The capture adapters refuse to overwrite an earlier report or snapshot.
  for (const file of [paths.reportPath, paths.pressThinkReportPath, paths.snapshotDir]) {
    moveAside(file);
  }
  state.startCommit = newHead;
  state.canonicalCommit = newHead;
  state.releaseVersion = readJson(path.join(root, 'version.json')).version;
  state.report = emptyReport(new Date().toISOString());
}

export function prepareChangedRelease(root, paths, report, { rebuildArticles = false } = {}) {
  const asOf = safeIso(report.captured_at).slice(0, 10);
  run(root, 'npm', [
    'run', 'refresh:social-release', '--', '--as-of', asOf,
    '--report', paths.reportPath,
  ]);
  if (rebuildArticles || articleReport(report)?.added || articleReport(report)?.updated) {
    run(root, 'npm', ['run', 'build-embeddings']);
  }
  run(root, 'npm', [
    'run', 'build-social-embeddings', '--', '--incremental',
    '--previous-archive', paths.baselinePath,
  ]);

  const currentVersion = readJson(path.join(root, 'version.json')).version;
  const nextVersion = incrementPatch(currentVersion);
  const stamped = applyVersion(root, {
    argVersion: nextVersion,
    verify: () => run(root, process.execPath, ['--test', 'tests/version-consistency.test.js']),
  });
  const browserPaths = [...stamped.changedFiles, ...incrementDataCache(root)];
  return browserPaths;
}

export function publishChangedRelease(root, paths, state, report) {
  const browserPaths = prepareChangedRelease(root, paths, report);
  configureJoeIdentity(root);
  stageReleaseCommit(root, browserPaths);

  if (git(root, ['status', '--porcelain'])) throw new Error('release commit left uncommitted changes');
  run(root, 'npm', ['run', 'census:stewardship']);
  stageCensusCommit(root);

  run(root, 'npm', ['test']);
  if (git(root, ['status', '--porcelain'])) throw new Error('final tested tree is not clean');
  assertRemoteHeadUnchanged(root, state.startCommit);
  run(root, 'git', ['push', 'origin', 'HEAD:main']);
  return {
    canonicalCommit: git(root, ['rev-parse', 'HEAD']),
    releaseVersion: readJson(path.join(root, 'version.json')).version,
  };
}

function prepare(root) {
  const paths = statePaths();
  const state = initialState(root);
  const dryRun = process.env.DRY_RUN === 'true';
  return runPreparation({
    dryRun,
    state,
    capture: () => captureBatch(root, paths, dryRun),
    publishChangedRelease: (report) => publishChangedRelease(root, paths, state, report),
    emit: output,
    rebaseOntoRemoteHead: () => rebaseOntoRemoteHead(root, paths, state),
  });
}

async function main() {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
  const command = process.argv[2];
  if (command === 'prepare-record-release') {
    const reportPath = process.argv[3];
    if (!reportPath || !path.isAbsolute(reportPath) || reportPath.startsWith(root + path.sep)) {
      throw new Error('Release preparation report must be outside the repository');
    }
    const paths = statePaths();
    fs.copyFileSync(path.join(root, 'data/archive-data.json'), paths.baselinePath);
    const report = emptyReport(new Date().toISOString());
    writeJson(paths.reportPath, report);
    const browserPaths = prepareChangedRelease(root, paths, report, { rebuildArticles: true });
    writeJson(reportPath, { paths: releasePaths(root, browserPaths) });
    return;
  }
  if (command === 'prepare') return prepare(root);
  throw new Error('usage: bluesky-stewardship-publisher.mjs prepare|prepare-record-release REPORT');
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  try {
    await main();
  } catch (error) {
    console.error(`Bluesky stewardship publisher: ${error.message}`);
    process.exitCode = 1;
  }
}

