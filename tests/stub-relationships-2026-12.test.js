/**
 * The eight curated articles that had text but no relationships now have
 * some, and every one quotes its own record's text (2026-12-01).
 */
import { it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { parse } from 'csv-parse/sync';
import { ROWS } from '../data/fixes/apply-2026-12-01-stub-relationships.js';

const read = (file) => parse(fs.readFileSync(new URL(`../data/${file}`, import.meta.url), 'utf8'), { columns: true });

it('gives each stub record relationships quoted from its own text', () => {
  const records = new Map(read('archive_records-public.csv').map((record) => [record.id, record]));
  const relationships = read('extracted_relationships.csv');
  for (const recordId of new Set(ROWS.map(([id]) => id))) {
    const rows = relationships.filter((row) => row.source_record_id === recordId);
    assert.ok(rows.length > 0, `${recordId} has relationships`);
    for (const row of rows) {
      assert.ok(records.get(recordId).raw_text.includes(row.context_snippet), `${row.relationship_id} quotes its record`);
    }
  }
});
