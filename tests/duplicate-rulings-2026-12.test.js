/**
 * The curator's 2026-12-01 rulings on three duplicate pairs (#864): one capture
 * of each work stays, the other is retired, and links to the retired record
 * lead to the one that stays.
 */
import { it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { parse } from 'csv-parse/sync';
import { DROP_IDS } from '../data/fixes/apply-2026-12-01-duplicate-rulings.js';

const read = (path) => parse(fs.readFileSync(new URL(path, import.meta.url), 'utf8'), { columns: true });

it('retires each duplicate, keeps its pair, and re-points links', () => {
  const records = read('../data/archive_records-public.csv');
  const ids = new Set(records.map((record) => record.id));
  for (const [retired, kept] of DROP_IDS) {
    assert.ok(!ids.has(retired), `${retired} is retired`);
    assert.ok(ids.has(kept), `${kept} stays`);
  }
  for (const record of records) {
    for (const id of (record.related_to || '').split(/[,;]\s*/).filter(Boolean)) {
      assert.ok(!DROP_IDS.has(id), `${record.id} still links to retired ${id}`);
    }
  }
  const relationships = read('../data/extracted_relationships.csv');
  assert.ok(relationships.every((row) => !DROP_IDS.has(row.source_record_id)));
});
