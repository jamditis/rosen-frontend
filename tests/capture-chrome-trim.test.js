/**
 * The Wayback page captures trimmed on 2026-12-01 (#864, follow-up 4) hold
 * only their article: no Wayback toolbar, and the kept text runs from the
 * recorded start marker to the recorded end marker.
 */
import { it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { parse } from 'csv-parse/sync';
import { BOUNDS } from '../data/fixes/apply-2026-12-01-capture-chrome-trim.js';

it('keeps only the article in each trimmed capture', () => {
  const records = new Map(parse(fs.readFileSync(new URL('../data/archive_records-public.csv', import.meta.url), 'utf8'), { columns: true })
    .map((record) => [record.id, record]));
  for (const bound of BOUNDS.filter((entry) => !entry.no_content)) {
    const text = records.get(bound.id).raw_text;
    assert.ok(!text.includes('The Wayback Machine -'), `${bound.id} has no Wayback toolbar`);
    assert.ok(text.startsWith(bound.start), `${bound.id} starts at the article`);
    assert.ok(text.endsWith(bound.end), `${bound.id} ends at the article`);
  }
});

it('empties the captures that hold no article, on the curator ruling', () => {
  const records = new Map(parse(fs.readFileSync(new URL('../data/archive_records-public.csv', import.meta.url), 'utf8'), { columns: true })
    .map((record) => [record.id, record]));
  for (const bound of BOUNDS.filter((entry) => entry.no_content)) {
    assert.equal(records.get(bound.id).raw_text, '', `${bound.id} has no chrome left`);
  }
});
