/**
 * apply-2026-12-01-curator-record-rulings.js
 *
 * Applies the curator's 2026-12-01 rulings on two records (issue #864).
 *
 * - RECORD-00161, "Tough Guy Journalism More in Vogue in LA" (PressThink,
 *   2003): its pull quote and key concepts came from the blog's sidebar, not
 *   the post. The pull quote becomes the post's "treating readers like adults"
 *   passage, cut from the post's own text so it matches word for word, and
 *   the key concepts become ones the post discusses.
 * - RECORD-00678, the HuffPost "John Harris and Jim Brady" post (2005): its
 *   2005-12-01 date was a placeholder. The capture links to a 2005-12-14 item
 *   and Wayback first captured it on 2005-12-16; the curator set 2005-12-14.
 *
 * Each edit runs only while the record still holds the old value. Rows the
 * fix does not change keep their bytes; see data/lib/csv-record-surgery.js.
 *
 * Usage: node data/fixes/apply-2026-12-01-curator-record-rulings.js [--dry-run]
 */
import { readFileSync, writeFileSync, renameSync } from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import { assertNoPendingCapture } from '../lib/pending-capture.js';
import { loadCsv, renderCsv, serializeRecord, verifyEdit } from '../lib/csv-record-surgery.js';

const RECORDS_PATH = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'archive_records-public.csv');
const OLD_QUOTE = 'Journalists think good information leads to opinion and argument.';
const NEW_CONCEPTS = 'Public editor, Disclosure, Bias, Transparency, View from Nowhere';
const NOTE = '[2026-12-01] Curator ruling (#864):';

function quoteFrom(text) {
  const start = text.indexOf('Okrent wasn');
  const end = text.indexOf('He was treating readers like adults.');
  if (start < 0 || end < start) throw new Error('RECORD-00161 no longer holds the passage');
  return text.slice(start, end + 'He was treating readers like adults.'.length).replace(/\s+/g, ' ');
}

function main() {
  const file = loadCsv(readFileSync(RECORDS_PATH, 'utf-8'));
  const changes = new Map();
  const byId = new Map(file.entries.map((entry) => [entry.record.id, entry.record]));

  const rutten = byId.get('RECORD-00161');
  if (rutten.pull_quote === OLD_QUOTE) {
    changes.set('RECORD-00161', {
      ...rutten,
      pull_quote: quoteFrom(rutten.raw_text),
      key_concepts: NEW_CONCEPTS,
      notes: `${rutten.notes} | ${NOTE} pull quote and key concepts replaced; the old ones came from the blog sidebar.`,
    });
  }
  const harris = byId.get('RECORD-00678');
  if (harris.publication_date === '2005-12-01') {
    changes.set('RECORD-00678', {
      ...harris,
      publication_date: '2005-12-14',
      notes: `${harris.notes} | ${NOTE} date set from the 2005-12-01 placeholder to 2005-12-14; the capture links a 2005-12-14 item and Wayback first captured it on 2005-12-16.`,
    });
  }
  if (!changes.size) {
    console.log('Nothing to change: both rulings are already applied.');
    return;
  }

  const raws = file.entries.map((entry) => (
    changes.has(entry.record.id) ? serializeRecord(changes.get(entry.record.id), file.columns) : entry.raw));
  const expected = file.entries.map((entry) => changes.get(entry.record.id) || entry.record);
  const text = renderCsv(file, raws);
  const problems = verifyEdit(text, expected, file.columns);
  if (problems.length) throw new Error(`edit did not verify, nothing written:\n${problems.join('\n')}`);
  console.log(`Changed ${[...changes.keys()].join(', ')}`);
  if (process.argv.includes('--dry-run')) return;
  assertNoPendingCapture(RECORDS_PATH);
  writeFileSync(`${RECORDS_PATH}.tmp`, text, 'utf-8');
  renameSync(`${RECORDS_PATH}.tmp`, RECORDS_PATH);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
