/**
 * apply-2026-12-01-capture-chrome-trim.js
 *
 * Trims Wayback page chrome out of raw_text on the records the shared-opening
 * audit found holding a whole Wayback page (issue #864, follow-up 4). The
 * curator approved trimming with a spot-check.
 *
 * data/fixes/2026-12-01-capture-chrome-bounds.json names, for each record, the
 * exact text where the article starts and where it ends. Both markers must
 * occur exactly once, start before end; otherwise nothing is written. Records
 * marked no_content hold no article at all and are left unchanged here.
 *
 * Rows the fix does not change keep their bytes; see data/lib/csv-record-surgery.js.
 * Re-runs are a no-op: a trimmed record no longer starts with the toolbar.
 *
 * Usage: node data/fixes/apply-2026-12-01-capture-chrome-trim.js [--dry-run]
 */
import { readFileSync, writeFileSync, renameSync } from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import { assertNoPendingCapture } from '../lib/pending-capture.js';
import { loadCsv, renderCsv, serializeRecord, verifyEdit } from '../lib/csv-record-surgery.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const RECORDS_PATH = path.join(HERE, '..', 'archive_records-public.csv');
export const BOUNDS = JSON.parse(readFileSync(path.join(HERE, '2026-12-01-capture-chrome-bounds.json'), 'utf-8'));
const TOOLBAR = 'The Wayback Machine -';

function only(text, marker, id, label) {
  const at = text.indexOf(marker);
  if (at < 0 || text.indexOf(marker, at + 1) >= 0) throw new Error(`${id}: ${label} marker must occur exactly once`);
  return at;
}

function main() {
  const file = loadCsv(readFileSync(RECORDS_PATH, 'utf-8'));
  const byId = new Map(file.entries.map((entry) => [entry.record.id, entry]));
  const changes = new Map();
  for (const bound of BOUNDS) {
    if (bound.no_content) continue;
    const { record } = byId.get(bound.id);
    if (!record.raw_text.includes(TOOLBAR)) continue;
    const start = only(record.raw_text, bound.start, bound.id, 'start');
    const end = only(record.raw_text, bound.end, bound.id, 'end') + bound.end.length;
    if (end <= start) throw new Error(`${bound.id}: end comes before start`);
    const text = record.raw_text.slice(start, end).trim();
    changes.set(bound.id, {
      ...record,
      raw_text: text,
      notes: `${record.notes} | [2026-12-01] raw_text trimmed to the article; Wayback toolbar and site chrome removed (#864).`,
    });
    console.log(`${bound.id}: ${record.raw_text.length} -> ${text.length} chars`);
  }
  if (!changes.size) {
    console.log('Nothing to change: every record is already trimmed.');
    return;
  }
  const raws = file.entries.map((entry) => (
    changes.has(entry.record.id) ? serializeRecord(changes.get(entry.record.id), file.columns) : entry.raw));
  const expected = file.entries.map((entry) => changes.get(entry.record.id) || entry.record);
  const text = renderCsv(file, raws);
  const problems = verifyEdit(text, expected, file.columns);
  if (problems.length) throw new Error(`edit did not verify, nothing written:\n${problems.join('\n')}`);
  if (process.argv.includes('--dry-run')) return;
  assertNoPendingCapture(RECORDS_PATH);
  writeFileSync(`${RECORDS_PATH}.tmp`, text, 'utf-8');
  renameSync(`${RECORDS_PATH}.tmp`, RECORDS_PATH);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
