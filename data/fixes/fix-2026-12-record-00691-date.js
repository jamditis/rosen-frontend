/**
 * fix-2026-12-record-00691-date.js
 *
 * Corrects the placeholder date on RECORD-00691. This is follow-up 6 of the
 * shared-opening audit (issue #864, docs/research/2026-11-shared-opening-raw-text-audit.md).
 *
 * RECORD-00691, "Filter the Best Stuff to the Front Page" (HuffPost), was
 * recovered from Wayback in February 2026 with publication_date 2008-01-01.
 * Its notes say the day and month are placeholders. Its own capture carries
 * the HuffPost posting line "Posted June 16, 2008", the same day as its
 * PressThink twin RECORD-00361, so the date becomes 2008-06-16.
 *
 * RECORD-00678 (also flagged in follow-up 6) is left alone: its capture has no
 * posting line, so its exact day needs a curator.
 *
 * The edit runs only while the record still holds the placeholder and its text
 * still holds the posting line. Rows the fix does not change keep their bytes;
 * see data/lib/csv-record-surgery.js. This does not regenerate the derived JSON.
 *
 * Usage: node data/fixes/fix-2026-12-record-00691-date.js [--dry-run]
 */
import { readFileSync, writeFileSync, renameSync } from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import { assertNoPendingCapture } from '../lib/pending-capture.js';
import { loadCsv, renderCsv, serializeRecord, verifyEdit } from '../lib/csv-record-surgery.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const RECORDS_PATH = path.join(ROOT, 'data', 'archive_records-public.csv');
const RECORD_ID = 'RECORD-00691';
const PLACEHOLDER = '2008-01-01';
const POSTED_LINE = 'Posted June 16, 2008';
const CORRECT_DATE = '2008-06-16';

function main() {
  const records = loadCsv(readFileSync(RECORDS_PATH, 'utf-8'));
  const entry = records.entries.find((candidate) => candidate.record.id === RECORD_ID);
  if (entry.record.publication_date !== PLACEHOLDER) {
    console.log(`Nothing to change: ${RECORD_ID} is dated ${entry.record.publication_date}.`);
    return;
  }
  if (!entry.record.raw_text.includes(POSTED_LINE)) {
    throw new Error(`${RECORD_ID} no longer carries "${POSTED_LINE}"`);
  }
  const next = {
    ...entry.record,
    publication_date: CORRECT_DATE,
    notes: `${entry.record.notes} | [2026-12-01] publication_date set from the placeholder `
      + `${PLACEHOLDER} to ${CORRECT_DATE}, from "${POSTED_LINE}" in the capture (issue #864).`,
  };
  const raws = records.entries.map((candidate) => (
    candidate === entry ? serializeRecord(next, records.columns) : candidate.raw));
  const expected = records.entries.map((candidate) => (candidate === entry ? next : candidate.record));
  const text = renderCsv(records, raws);
  const problems = verifyEdit(text, expected, records.columns);
  if (problems.length) throw new Error(`edit did not verify, nothing written:\n${problems.join('\n')}`);

  console.log(`${RECORD_ID}: publication_date ${PLACEHOLDER} -> ${CORRECT_DATE}`);
  if (process.argv.includes('--dry-run')) {
    console.log('Dry run: nothing written.');
    return;
  }
  assertNoPendingCapture(RECORDS_PATH);
  writeFileSync(`${RECORDS_PATH}.tmp`, text, 'utf-8');
  renameSync(`${RECORDS_PATH}.tmp`, RECORDS_PATH);
  console.log(`Wrote ${RECORDS_PATH}`);
}

main();
