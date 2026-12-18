import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

import {
  changedPaths,
  RETRY_UNSAFE_PATH,
  rebaseOntoRemoteHead,
  runPreparation,
  stageCensusCommit,
  stageReleaseCommit,
} from '../.github/scripts/bluesky-stewardship-publisher.mjs';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const START = '1'.repeat(40);
const PUBLISHED = '2'.repeat(40);
const NOW = '2026-10-14T18:47:00.000Z';

function report(rows = 1) {
  return {
    schema_version: 1,
    captured_at: NOW,
    newest_source_time: '2026-10-14T17:30:00.000Z',
    counts: { captured: rows, admitted: rows, context_only: 0 },
    canonical: { rows_appended: rows },
    decisions: Array.from({ length: rows }, (_, index) => ({
      uri: `at://did:plc:3t37x6vfigdzzp2gjcfnzlz4/app.bsky.feed.post/${index}`,
      decision: 'admit',
      record_id: `BSKY-${String(index + 1).padStart(5, '0')}`,
    })),
  };
}

function state() {
  return {
    phase: 'initialized',
    startCommit: START,
    canonicalCommit: START,
    releaseVersion: '3.8.37',
    report: report(0),
    errorClass: null,
  };
}

function preparation(overrides = {}) {
  const calls = [];
  const outputs = new Map();
  const api = {
    calls,
    outputs,
    dryRun: false,
    state: state(),
    capture: () => report(),
    publishChangedRelease: () => {
      calls.push('publish');
      return { canonicalCommit: PUBLISHED, releaseVersion: '3.8.38' };
    },
    emit: (name, value) => outputs.set(name, value),
    ...overrides,
  };
  return api;
}

function gitCommand(directory, args, { trim = true } = {}) {
  const output = execFileSync('git', args, { cwd: directory, encoding: 'utf8' });
  return trim ? output.trim() : output;
}

function gitFixture(t, files) {
  const directory = fs.mkdtempSync(path.join(process.env.TMPDIR || '/tmp', 'rosen-publisher-git-'));
  t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
  gitCommand(directory, ['init', '-q']);
  gitCommand(directory, ['config', 'user.name', 'Joe Amditis']);
  gitCommand(directory, ['config', 'user.email', '6799804+jamditis@users.noreply.github.com']);
  for (const [relativePath, content] of Object.entries(files)) {
    const filePath = path.join(directory, relativePath);
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    fs.writeFileSync(filePath, content);
  }
  gitCommand(directory, ['add', '--all']);
  gitCommand(directory, ['commit', '-q', '-m', 'fixture baseline']);
  return directory;
}

it('commits the exact article CSV, semantic pair, and source journal paths', (t) => {
  const directory = gitFixture(t, { 'baseline.txt': 'baseline\n' });
  const files = {
    'data/archive_records-public.csv': 'id,title\nRECORD-00001,Example\n',
    'data/archive-embeddings.json': '{"sha256":"example"}\n',
    'data/archive-embeddings.bin': 'example-vector-bytes',
    'preservation/pressthink/versions.jsonl': '{"source":{"id":1}}\n',
  };
  for (const [name, body] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(directory, name)), { recursive: true });
    fs.writeFileSync(path.join(directory, name), body);
  }
  stageReleaseCommit(directory, []);
  const committed = gitCommand(directory, ['diff-tree', '--no-commit-id', '--name-only', '-r', 'HEAD']).split('\n').sort();
  assert.deepEqual(committed, Object.keys(files).sort());
  assert.equal(gitCommand(directory, ['status', '--porcelain']), '');
  fs.writeFileSync(path.join(directory, 'preservation/pressthink/unapproved.txt'), 'unexpected\n');
  assert.throws(() => stageReleaseCommit(directory, []), /unapproved path/);
});

describe('Bluesky stewardship preparation used by the CLI', () => {
  it('publishes a durable reservation repair without new source content', () => {
    const combined = { ...report(0), pressthink: { captured: 227, added: 0,
      updated: 0, versions_added: 0, reservations_advanced: true, changed: true } };
    const ops = preparation({ capture: () => combined });
    assert.equal(runPreparation(ops).phase, 'pushed');
    assert.equal(ops.outputs.get('mode'), 'pushed');
  });
  it('publishes article source changes even when no Bluesky rows were added', () => {
    const combined = {
      ...report(0),
      pressthink: { captured: 227, added: 1, updated: 0, versions_added: 227, changed: true },
    };
    const ops = preparation({ capture: () => combined });
    const result = runPreparation(ops);
    assert.equal(result.phase, 'pushed');
    assert.equal(result.canonicalCommit, PUBLISHED);
    assert.equal(ops.outputs.get('canonical_commit'), PUBLISHED);
    assert.equal(result.report.counts.captured, 0);
    assert.equal(result.report.pressthink.captured, 227);
  });

  it('refuses an inconsistent article change report before publication', () => {
    const combined = {
      ...report(0),
      pressthink: { captured: 227, added: 0, updated: 0, versions_added: 0, changed: true },
    };
    const ops = preparation({ capture: () => combined });
    assert.throws(() => runPreparation(ops), /PressThink batch report change state/);
    assert.equal(ops.state.phase, 'failed');
    assert.equal(ops.state.canonicalCommit, START);
  });

  it('emits no_change without publishing when no rows are missing', () => {
    const ops = preparation({ capture: () => report(0) });
    const result = runPreparation(ops);
    assert.equal(result.phase, 'no_change');
    assert.equal(ops.outputs.get('mode'), 'no_change');
    assert.deepEqual(ops.calls, []);
  });

  it('records a dry run without publishing', () => {
    const ops = preparation({ dryRun: true });
    const prepared = runPreparation(ops);
    assert.equal(prepared.phase, 'dry_run');
    assert.equal(ops.outputs.get('mode'), 'dry_run');
    assert.deepEqual(ops.calls, []);
  });

  it('reports a failed mode and error class when changed-release checks fail', () => {
    const ops = preparation({
      publishChangedRelease: () => { throw new Error('tests failed'); },
    });
    assert.throws(() => runPreparation(ops), /tests failed/);
    assert.equal(ops.state.phase, 'failed');
    assert.equal(ops.outputs.get('mode'), 'failed');
    assert.equal(ops.outputs.get('error_class'), 'prepare_failed');
  });
});

describe('Bluesky release staging uses raw Git porcelain records', () => {
  it('keeps the first unstaged release path intact and commits it', (t) => {
    const directory = gitFixture(t, { 'data/social_posts.csv': 'before\n' });
    fs.writeFileSync(path.join(directory, 'data/social_posts.csv'), 'after\n');

    assert.deepEqual(changedPaths(directory), ['data/social_posts.csv']);
    stageReleaseCommit(directory, []);

    assert.equal(gitCommand(directory, ['status', '--porcelain']), '');
    assert.equal(
      gitCommand(directory, ['show', '--pretty=', '--name-only', 'HEAD']),
      'data/social_posts.csv',
    );
  });

  it('explicitly stages newly generated social embedding build metadata', (t) => {
    const directory = gitFixture(t, { 'data/social_posts.csv': 'before\n' });
    const metadataPath = path.join(directory, 'data/archive-social-embeddings-build.json');
    fs.writeFileSync(metadataPath, '{"version":1}\n');

    stageReleaseCommit(directory, []);

    assert.equal(gitCommand(directory, ['status', '--porcelain']), '');
    assert.equal(
      gitCommand(directory, ['show', '--pretty=', '--name-only', 'HEAD']),
      'data/archive-social-embeddings-build.json',
    );
  });

  it('keeps the first unstaged census path intact and commits only census output', (t) => {
    const directory = gitFixture(t, {
      'data/stewardship-census.json': '{"count":1}\n',
      'data/stewardship-census.md': 'Count: 1\n',
    });
    fs.writeFileSync(path.join(directory, 'data/stewardship-census.json'), '{"count":2}\n');

    assert.deepEqual(changedPaths(directory), ['data/stewardship-census.json']);
    stageCensusCommit(directory);

    assert.equal(gitCommand(directory, ['status', '--porcelain']), '');
    assert.equal(
      gitCommand(directory, ['show', '--pretty=', '--name-only', 'HEAD']),
      'data/stewardship-census.json',
    );
  });

  it('refuses an unapproved unstaged path before staging a release commit', (t) => {
    const directory = gitFixture(t, { 'README.md': 'before\n' });
    const initialHead = gitCommand(directory, ['rev-parse', 'HEAD']);
    fs.writeFileSync(path.join(directory, 'README.md'), 'after\n');

    assert.throws(() => stageReleaseCommit(directory, []), /unapproved path: README\.md/);
    assert.equal(gitCommand(directory, ['rev-parse', 'HEAD']), initialHead);
    assert.equal(gitCommand(directory, ['diff', '--cached', '--name-only']), '');
  });

  it('rejects a NUL-delimited rename record', (t) => {
    const directory = gitFixture(t, { 'data/social_posts.csv': 'before\n' });
    gitCommand(directory, ['mv', 'data/social_posts.csv', 'data/archive-data.json']);
    assert.throws(() => changedPaths(directory), /does not allow renamed or copied paths/);
  });
});

describe('stewardship workflow boundary', () => {
  for (const [file, scheduled] of [['bluesky-stewardship.yml', true], ['pressthink-stewardship.yml', false]]) {
    it(`${file} commits to protected main and never writes pressthink.org`, () => {
      const workflow = fs.readFileSync(path.join(root, '.github/workflows', file), 'utf8');
      assert.equal(/cron: '47 18 \* \* 0-6'/.test(workflow), scheduled);
      assert.match(workflow, /type: boolean\n\s+default: true/);
      assert.match(workflow, /if: github\.ref == 'refs\/heads\/main'/);
      assert.match(workflow, /npm ci --ignore-scripts/);
      assert.match(workflow, /path: backend\/\.venv/);
      assert.match(workflow, /hashFiles\('backend\/poetry\.lock'\)/);
      assert.match(workflow, /poetry install --without dev --no-interaction/);
      assert.match(
        workflow,
        /working-directory: backend\n\s+run: poetry run node \.\.\/\.github\/scripts\/bluesky-stewardship-publisher\.mjs prepare/,
      );
      assert.doesNotMatch(workflow, /python -m pip install/);
      assert.doesNotMatch(workflow, /^\s*run: python\b/m);
      assert.ok(
        workflow.indexOf('- name: Checkout tested main with write token')
          < workflow.indexOf('- name: Cache Poetry dependencies'),
        'the token checkout must finish before the in-project Poetry environment is restored',
      );
      assert.equal((workflow.match(/git lfs pull/g) || []).length, 2);
      // deploy.yml is the only workflow that writes pressthink.org.
      assert.doesNotMatch(workflow, /deploy_full_site|ROSEN_SFTP|verify-live-deploy/);
      assert.doesNotMatch(workflow, /issues: write|continue-on-error/);
      assert.doesNotMatch(workflow, /git (?:push|pull).*--force|git rebase/);
      assert.doesNotMatch(workflow, /git add -A/);
    });
  }

  it('captures Bluesky into the report path the release reads', () => {
    const publisher = fs.readFileSync(path.join(root, '.github/scripts/bluesky-stewardship-publisher.mjs'), 'utf8');
    assert.match(publisher, /bluesky_batch_update\.py/);
    assert.match(publisher, /'--report', paths\.reportPath/);
  });
});

describe('a stewardship run retries once after main moves', () => {
  function staleHead() {
    const error = new Error('origin/main moved after the tested checkout');
    error.errorClass = 'stale_remote_head';
    return error;
  }

  it('rebuilds the whole candidate on the new head and publishes it', () => {
    let publishes = 0;
    const ops = preparation({
      capture: () => { ops.calls.push('capture'); return report(); },
      publishChangedRelease: () => {
        publishes += 1;
        ops.calls.push(`publish:${publishes}`);
        if (publishes === 1) throw staleHead();
        return { canonicalCommit: PUBLISHED, releaseVersion: '3.8.38' };
      },
      rebaseOntoRemoteHead: () => ops.calls.push('rebase'),
    });
    const result = runPreparation(ops);
    assert.equal(result.phase, 'pushed');
    assert.equal(result.errorClass, null);
    assert.deepEqual(ops.calls, ['capture', 'publish:1', 'rebase', 'capture', 'publish:2']);
  });

  it('fails without a second retry when main moves again', () => {
    const ops = preparation({
      publishChangedRelease: () => { ops.calls.push('publish'); throw staleHead(); },
      rebaseOntoRemoteHead: () => ops.calls.push('rebase'),
    });
    assert.throws(() => runPreparation(ops), /origin\/main moved/);
    assert.equal(ops.state.phase, 'failed');
    assert.equal(ops.state.errorClass, 'stale_remote_head');
    assert.deepEqual(ops.calls, ['publish', 'rebase', 'publish']);
  });

  it('fails without retrying when the new head cannot be rebuilt safely', () => {
    const ops = preparation({
      publishChangedRelease: () => { ops.calls.push('publish'); throw staleHead(); },
      rebaseOntoRemoteHead: () => {
        const error = new Error('main moved with release tooling changes');
        error.errorClass = 'stale_remote_head';
        throw error;
      },
    });
    assert.throws(() => runPreparation(ops), /release tooling changes/);
    assert.equal(ops.state.errorClass, 'stale_remote_head');
    assert.deepEqual(ops.calls, ['publish']);
  });

  it('does not retry other failures', () => {
    const ops = preparation({
      publishChangedRelease: () => { ops.calls.push('publish'); throw new Error('tests failed'); },
      rebaseOntoRemoteHead: () => ops.calls.push('rebase'),
    });
    assert.throws(() => runPreparation(ops), /tests failed/);
    assert.deepEqual(ops.calls, ['publish']);
  });
});

describe('rebasing a stale stewardship checkout', () => {
  function remoteFixture(t) {
    const origin = gitFixture(t, {
      'data/social_posts.csv': 'id\nBSKY-00001\n',
      'version.json': '{"version":"3.8.37"}\n',
    });
    gitCommand(origin, ['branch', '-M', 'main']);
    const startCommit = gitCommand(origin, ['rev-parse', 'HEAD']);
    const work = fs.mkdtempSync(path.join(process.env.TMPDIR || '/tmp', 'rosen-publisher-work-'));
    t.after(() => fs.rmSync(work, { recursive: true, force: true }));
    execFileSync('git', ['clone', '-q', origin, work]);
    gitCommand(work, ['config', 'user.name', 'Joe Amditis']);
    gitCommand(work, ['config', 'user.email', '6799804+jamditis@users.noreply.github.com']);
    gitCommand(work, ['checkout', '-q', '--detach', 'origin/main']);
    // The first attempt's release commit, tested only against the old head.
    fs.writeFileSync(path.join(work, 'data/social_posts.csv'), 'id\nBSKY-00001\nBSKY-00002\n');
    gitCommand(work, ['commit', '-q', '-am', 'data: publish source stewardship update']);
    fs.writeFileSync(path.join(work, 'data/stray.json'), '{}\n');
    const temporary = fs.mkdtempSync(path.join(process.env.TMPDIR || '/tmp', 'rosen-publisher-temp-'));
    t.after(() => fs.rmSync(temporary, { recursive: true, force: true }));
    const paths = {
      reportPath: path.join(temporary, 'bluesky-batch-report.json'),
      pressThinkReportPath: path.join(temporary, 'pressthink-batch-report.json'),
      snapshotDir: path.join(temporary, 'bluesky-source-snapshot'),
    };
    fs.writeFileSync(paths.reportPath, '{}\n');
    fs.mkdirSync(paths.snapshotDir);
    return {
      origin, work, paths, startCommit,
      state: { ...state(), startCommit, canonicalCommit: startCommit },
    };
  }

  function moveMain(origin, file, content) {
    fs.mkdirSync(path.dirname(path.join(origin, file)), { recursive: true });
    fs.writeFileSync(path.join(origin, file), content);
    gitCommand(origin, ['add', '--all']);
    gitCommand(origin, ['commit', '-q', '-m', 'someone else merged']);
    return gitCommand(origin, ['rev-parse', 'HEAD']);
  }

  it('resets to the new main, clears the first attempt and moves its reports aside', (t) => {
    const fixture = remoteFixture(t);
    const newHead = moveMain(fixture.origin, 'docs/note.md', 'merged\n');
    const executed = [];
    rebaseOntoRemoteHead(fixture.work, fixture.paths, fixture.state, {
      execute: (_root, command, args) => executed.push([command, ...args].join(' ')),
    });
    assert.equal(gitCommand(fixture.work, ['rev-parse', 'HEAD']), newHead);
    assert.equal(gitCommand(fixture.work, ['status', '--porcelain']), '');
    assert.equal(fs.readFileSync(path.join(fixture.work, 'data/social_posts.csv'), 'utf8'), 'id\nBSKY-00001\n');
    assert.deepEqual(executed, ['git lfs pull']);
    assert.equal(fixture.state.startCommit, newHead);
    assert.equal(fixture.state.canonicalCommit, newHead);
    assert.equal(fixture.state.releaseVersion, '3.8.37');
    assert.equal(fs.existsSync(fixture.paths.reportPath), false);
    assert.equal(fs.existsSync(fixture.paths.snapshotDir), false);
    assert.equal(fs.existsSync(`${fixture.paths.reportPath}.stale-1`), true);
    assert.equal(fs.existsSync(`${fixture.paths.snapshotDir}.stale-1`), true);
  });

  for (const file of [
    'package-lock.json',
    'backend/poetry.lock',
    '.github/scripts/bluesky-stewardship-publisher.mjs',
    'scripts/bump-version.mjs',
  ]) {
    it(`refuses to retry when main changed ${file}`, (t) => {
      const fixture = remoteFixture(t);
      const before = gitCommand(fixture.work, ['rev-parse', 'HEAD']);
      moveMain(fixture.origin, file, 'changed\n');
      assert.throws(
        () => rebaseOntoRemoteHead(fixture.work, fixture.paths, fixture.state, {
              execute: () => {},
        }),
        (error) => error.errorClass === 'stale_remote_head' && /release tooling/.test(error.message),
      );
      assert.equal(gitCommand(fixture.work, ['rev-parse', 'HEAD']), before);
      assert.equal(fixture.state.startCommit, fixture.startCommit);
    });
  }
});

it('refuses a retry when main changed any module the running publisher imported', () => {
  // The retry reuses the modules already loaded in memory, so every local
  // import of the publisher must be on the unsafe list.
  const publisherDir = path.join(root, '.github/scripts');
  const source = fs.readFileSync(path.join(publisherDir, 'bluesky-stewardship-publisher.mjs'), 'utf8');
  const localImports = [...source.matchAll(/^import[^;]*?from '(\.{1,2}\/[^']+)';/gms)]
    .map((match) => path.relative(root, path.resolve(publisherDir, match[1])).split(path.sep).join('/'));
  assert.ok(localImports.length > 0);
  for (const file of localImports) {
    assert.ok(RETRY_UNSAFE_PATH.test(file), `${file} is imported by the publisher but a retry would not refuse a change to it`);
  }
  assert.equal(RETRY_UNSAFE_PATH.test('data/social_posts.csv'), false);
  assert.equal(RETRY_UNSAFE_PATH.test('scripts/refresh-social-release-artifacts.mjs'), false);
});
