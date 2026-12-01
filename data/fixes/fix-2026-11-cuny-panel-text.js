/**
 * fix-2026-11-cuny-panel-text.js
 *
 * Replaces the wrong transcript on RECORD-00032. This is follow-up 2 of the
 * shared-opening audit (issue #864, docs/research/2026-11-shared-opening-raw-text-audit.md).
 *
 * RECORD-00032, "Journalism: Where we went wrong and what we can do about it",
 * is a 63-minute CUNY post-election panel (https://youtu.be/o_SzPrd2RNw,
 * 2016-11-18). Its raw_text was a transcript of the 2010 ABC Australia
 * interview on horse-race journalism, which is RECORD-00033.
 *
 * On 2026-12-01 the video page confirmed the title, the 3,789-second length,
 * and the 2016-11-18 publish date. It offers no caption track: the record's own
 * notes already say subtitles are disabled. So the panel has no transcript to
 * fetch. Its summary, pull quote, and five relationships come from the video
 * description, so the description becomes raw_text. A transcript can replace
 * it later if someone makes one.
 *
 * The edit runs only while RECORD-00032 still holds the ABC transcript, and
 * only if every relationship on the record quotes the new text. Rows the fix
 * does not change keep their bytes; see data/lib/csv-record-surgery.js. This
 * does not regenerate the derived JSON.
 *
 * Usage: node data/fixes/fix-2026-11-cuny-panel-text.js [--dry-run]
 */
import { readFileSync, writeFileSync, renameSync } from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import { assertNoPendingCapture } from '../lib/pending-capture.js';
import { loadCsv, renderCsv, serializeRecord, verifyEdit } from '../lib/csv-record-surgery.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const RECORDS_PATH = path.join(ROOT, 'data', 'archive_records-public.csv');
const RELATIONSHIPS_PATH = path.join(ROOT, 'data', 'extracted_relationships.csv');

const RECORD_ID = 'RECORD-00032';
const ABC_TRANSCRIPT_OPENING = 'if you were following an election campaign 20 years ago';
const CHECKED = '2026-12-01';
// The video description, as the YouTube watch page served it on 2026-12-01,
// with trailing spaces trimmed from each line.
const DESCRIPTION = [
  'Part 1 of 2 from our special post-election panel examining where reporting of the long election cycle fell short. Then we will look at ways to improve journalism and particularly political journalism, and new ways to cover this time in America.',
  '',
  'Our first panel includes:',
  'Borja Echevarria, Vice President of Digital, Univision News',
  'Jay Rosen, NYU journalism professor',
  'Peter Beinart, CUNY J-School professor and columnist',
  'Ben Domenech, Founder and Publisher, The Federalist',
].join('\n');

function main() {
  const records = loadCsv(readFileSync(RECORDS_PATH, 'utf-8'));
  const panel = records.entries.find((entry) => entry.record.id === RECORD_ID);
  if (!panel.record.raw_text.startsWith(ABC_TRANSCRIPT_OPENING)) {
    console.log(`Nothing to change: ${RECORD_ID} no longer holds the ABC transcript.`);
    return;
  }
  if (!panel.record.url.includes('o_SzPrd2RNw')) throw new Error(`${RECORD_ID} has a different URL`);
  if (!DESCRIPTION.includes(panel.record.pull_quote)) throw new Error('the pull quote is not in the description');

  const relationships = loadCsv(readFileSync(RELATIONSHIPS_PATH, 'utf-8')).entries
    .map((entry) => entry.record)
    .filter((row) => row.source_record_id === RECORD_ID);
  if (relationships.length === 0) throw new Error(`${RECORD_ID} has no relationships`);
  for (const row of relationships) {
    if (!DESCRIPTION.includes(row.context_snippet.trim())) {
      throw new Error(`${row.relationship_id} does not quote the description`);
    }
  }

  const next = {
    ...panel.record,
    raw_text: DESCRIPTION,
    notes: `${panel.record.notes} | [${CHECKED}] raw_text held the transcript of the 2010 ABC `
      + 'interview (RECORD-00033). The video page confirms this is the 2016 CUNY panel and offers '
      + 'no captions, so raw_text is now the video description (issue #864).',
  };
  const raws = [];
  const expected = [];
  for (const entry of records.entries) {
    const changed = entry === panel;
    raws.push(changed ? serializeRecord(next, records.columns) : entry.raw);
    expected.push(changed ? next : entry.record);
  }
  const text = renderCsv(records, raws);
  const problems = verifyEdit(text, expected, records.columns);
  if (problems.length) throw new Error(`edit did not verify, nothing written:\n${problems.join('\n')}`);

  console.log(`${RECORD_ID}: raw_text ${panel.record.raw_text.length} -> ${DESCRIPTION.length} chars`);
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
