/**
 * Curator rulings of 2026-12-01 on two records (#864): RECORD-00161 gets a
 * pull quote and key concepts from its own post instead of the blog sidebar,
 * and RECORD-00678 gets a date in place of its 2005-12-01 placeholder.
 */
import { it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { parse } from 'csv-parse/sync';

const records = new Map(
  parse(fs.readFileSync(new URL('../data/archive_records-public.csv', import.meta.url), 'utf8'), { columns: true })
    .map((record) => [record.id, record]),
);

it('quotes RECORD-00161 from its own post', () => {
  const record = records.get('RECORD-00161');
  assert.match(record.pull_quote, /He was treating readers like adults\.$/);
  assert.ok(record.raw_text.includes(record.pull_quote), 'the pull quote is in the post text');
  assert.equal(record.key_concepts, 'Public editor, Disclosure, Bias, Transparency, View from Nowhere');
});

it('dates RECORD-00678 to the curator ruling', () => {
  assert.equal(records.get('RECORD-00678').publication_date, '2005-12-14');
});
