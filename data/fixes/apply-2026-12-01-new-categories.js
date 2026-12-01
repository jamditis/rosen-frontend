/**
 * apply-2026-12-01-new-categories.js
 *
 * Tags records with the four thematic categories the curator added on
 * 2026-12-01 (issue #524). Each category is applied by a rule over a record's
 * key_concepts and tags, the same rules that produced the counts the curator
 * chose from. A record keeps every category it already has; a matching
 * category is appended. backend/schema.json and ADDING-RECORDS.md list the
 * four names, so the reviewer does not strip them.
 *
 * Both source CSVs are edited, curated records and social posts. Rows the
 * migration does not change keep their bytes; see data/lib/csv-record-surgery.js.
 * Re-runs are a no-op. This does not regenerate the derived JSON.
 *
 * Usage: node data/fixes/apply-2026-12-01-new-categories.js [--dry-run]
 */
import { readFileSync, writeFileSync, renameSync } from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import { assertNoPendingCapture } from '../lib/pending-capture.js';
import { loadCsv, renderCsv, serializeRecord, verifyEdit } from '../lib/csv-record-surgery.js';

const DATA_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const FILES = ['archive_records-public.csv', 'social_posts.csv'].map((name) => path.join(DATA_DIR, name));

export const CATEGORY_RULES = [
  ['Objectivity & the View from Nowhere',
    /view from nowhere|he said.?she said|false balance|objectivity|production of innocence|both.?sides|parity product|false equivalence/],
  ['Public & Civic Journalism',
    /public journalism|civic journalism|audience atomization|public life|deliberation/],
  ['Savvy & Insider Journalism',
    /church of the savvy|savvy|access journalism|press access|insider|verification in reverse|rollout journalism/],
  ['Campaign & Election Coverage',
    /horse.?race|citizens.? agenda|not the odds but the stakes|campaign coverage|election coverage|campaign journalism/],
];

/** The categories a record should gain, in rule order. */
export function categoriesToAdd(record) {
  const evidence = `${record.key_concepts || ''} | ${record.tags || ''}`.toLowerCase();
  const current = (record.thematic_categories || '').split(',').map((name) => name.trim()).filter(Boolean);
  return CATEGORY_RULES
    .filter(([name, rule]) => rule.test(evidence) && !current.includes(name))
    .map(([name]) => name);
}

function main() {
  const outputs = [];
  for (const filePath of FILES) {
    const file = loadCsv(readFileSync(filePath, 'utf-8'));
    let changed = 0;
    const raws = [];
    const expected = [];
    for (const entry of file.entries) {
      const additions = categoriesToAdd(entry.record);
      if (!additions.length) {
        raws.push(entry.raw);
        expected.push(entry.record);
        continue;
      }
      const current = (entry.record.thematic_categories || '').split(',').map((name) => name.trim()).filter(Boolean);
      const next = { ...entry.record, thematic_categories: [...current, ...additions].join(', ') };
      raws.push(serializeRecord(next, file.columns));
      expected.push(next);
      changed += 1;
    }
    const text = renderCsv(file, raws);
    const problems = verifyEdit(text, expected, file.columns);
    if (problems.length) throw new Error(`${filePath} did not verify:\n${problems.join('\n')}`);
    outputs.push([filePath, text, changed]);
    console.log(`${path.basename(filePath)}: ${changed} records gain a category`);
  }
  if (process.argv.includes('--dry-run')) {
    console.log('Dry run: nothing written.');
    return;
  }
  assertNoPendingCapture(FILES[0]);
  for (const [filePath, text, changed] of outputs) {
    if (!changed) continue;
    writeFileSync(`${filePath}.tmp`, text, 'utf-8');
    renameSync(`${filePath}.tmp`, filePath);
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
