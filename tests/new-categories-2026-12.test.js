/**
 * The four thematic categories the curator added on 2026-12-01 (#524) are in
 * the schema, the curator guide, and on published records, so each shows up in
 * the sidebar. A category on no record never appears there.
 */
import { it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { CATEGORY_RULES } from '../data/fixes/apply-2026-12-01-new-categories.js';

const read = (path) => fs.readFileSync(new URL(path, import.meta.url), 'utf8');

it('lists each new category in the schema and the curator guide', () => {
  const schema = JSON.parse(read('../backend/schema.json')).taxonomy.thematic_categories.map((entry) => entry.name);
  const guide = read('../ADDING-RECORDS.md');
  for (const [name] of CATEGORY_RULES) {
    assert.ok(schema.includes(name), `${name} is in backend/schema.json`);
    assert.ok(guide.includes(`- \`${name}\``), `${name} is in the ADDING-RECORDS.md list`);
    assert.ok(!name.includes(','), `${name} has no comma, which would split it in the CSV`);
  }
});

it('puts each new category on published records', () => {
  const { records } = JSON.parse(read('../data/archive-data.json'));
  for (const [name] of CATEGORY_RULES) {
    const count = records.filter((record) => (record.categories || []).includes(name)).length;
    assert.ok(count > 0, `${name} is on at least one published record`);
  }
});
