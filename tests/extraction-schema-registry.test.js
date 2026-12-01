/**
 * The extraction schema stays inside the relationship-type registry.
 *
 * backend/entity_extraction_schema.json tells the extractor which entity types
 * each relationship may join. data/relationship-type-registry.json holds the
 * curator-approved rules (#737) that the graph validator enforces. If the
 * schema allows a pairing the registry forbids, every extraction run writes
 * rows that land straight in review; for Originated By, the schema kept the
 * reversed direction after #737 flipped it, so new rows came out backwards.
 */
import { it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const read = (path) => JSON.parse(fs.readFileSync(new URL(path, import.meta.url), 'utf8'));

it('allows no pairing the registry forbids', () => {
  const registry = read('../data/relationship-type-registry.json').types;
  const schema = read('../backend/entity_extraction_schema.json').relationship_types;
  const drift = [];
  for (const [type, rule] of Object.entries(schema)) {
    const accepted = registry[type];
    assert.ok(accepted, `${type} is in the extraction schema but not the registry`);
    for (const source of rule.valid_source_types) {
      if (!accepted.allowedSourceTypes.includes(source)) drift.push(`${type} source ${source}`);
    }
    for (const target of rule.valid_target_types) {
      if (!accepted.allowedTargetTypes.includes(target)) drift.push(`${type} target ${target}`);
    }
  }
  assert.deepEqual(drift, []);
});
