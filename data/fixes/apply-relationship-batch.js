/**
 * apply-relationship-batch.js
 *
 * Appends one reviewed batch of relationships to extracted_relationships.csv,
 * adding any entity the batch names that the table does not have yet.
 *
 * A batch is a module under data/fixes/relationship-batches/ that exports
 * ROWS. Each row is { record, source, type, target, snippet }, where source and
 * target are either an existing entity id ("P0005") or a new entity as
 * { name, type } ("Person", "Organization", "Work", "Concept", "Event",
 * "Location"). The curator approved agent-proposed batches with a spot-check
 * (2026-12-01).
 *
 * Nothing is written unless every row passes:
 * - the record exists and its raw_text contains the snippet word for word;
 * - the relationship type is accepted in data/relationship-type-registry.json
 *   and allows the source and target entity types;
 * - an existing id is in the entity table.
 * A new entity whose name and type match an existing entity (case-insensitive)
 * reuses that entity, so a batch cannot mint a duplicate. New ids continue each
 * prefix's sequence and never reuse a retired id from entity-merges.csv.
 *
 * total_mentions counts the records an entity is mentioned in. Each record
 * where the batch links an entity that had no relationship there yet adds one;
 * a new entity starts at the number of batch records that mention it.
 *
 * Rows the batch does not change keep their bytes; see data/lib/csv-record-surgery.js.
 * A batch whose rows are all present already is a no-op, so re-runs are safe; a
 * batch with only some of its rows present is refused rather than half-applied.
 *
 * Usage: node data/fixes/apply-relationship-batch.js data/fixes/relationship-batches/<file>.js [--dry-run]
 */
import { readFileSync, writeFileSync, renameSync } from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { assertNoPendingCapture } from '../lib/pending-capture.js';
import { parse } from 'csv-parse/sync';
import { loadCsv, renderCsv, serializeRecord, verifyEdit } from '../lib/csv-record-surgery.js';

const DATA = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const RECORDS_PATH = path.join(DATA, 'archive_records-public.csv');
const SOCIAL_PATH = path.join(DATA, 'social_posts.csv');
const ENTITIES_PATH = path.join(DATA, 'extracted_entities.csv');
const RELATIONSHIPS_PATH = path.join(DATA, 'extracted_relationships.csv');
const MERGES_PATH = path.join(DATA, 'entity-merges.csv');
const REGISTRY_PATH = path.join(DATA, 'relationship-type-registry.json');
const PREFIX = { Person: 'P', Organization: 'O', Work: 'W', Concept: 'C', Event: 'E', Location: 'L' };

/**
 * Whether a batch is already applied: 'applied' when every row exists (same
 * record, type, snippet, source, and target), 'new' when none does. An endpoint
 * given as an id matches that id; one given as { name, type } matches by name,
 * case-insensitive. A partial match is refused, so an overlapping batch cannot
 * silently drop its unapplied rows.
 */
export function batchState(rows, relationships) {
  const sameEndpoint = (endpoint, id, name) => (typeof endpoint === 'string'
    ? endpoint === id
    : endpoint.name.trim().toLowerCase() === (name || '').toLowerCase());
  const present = rows.filter((row) => relationships.some((rel) => rel.source_record_id === row.record
    && rel.relationship_type === row.type
    && rel.context_snippet === row.snippet
    && sameEndpoint(row.source, rel.source_entity_id, rel.source_entity_name)
    && sameEndpoint(row.target, rel.target_entity_id, rel.target_entity_name))).length;
  if (present === 0) return 'new';
  if (present === rows.length) return 'applied';
  throw new Error(`batch is partly applied (${present} of ${rows.length} rows exist); resolve the overlap first`);
}

/** Plan a batch against the current tables; throws on any invalid row. */
export function planBatch(rows, { records, entities, relationships, retired, registry, date }) {
  const byId = new Map(entities.map((entity) => [entity.entity_id, entity]));
  const byName = new Map(entities.map((entity) => [`${entity.entity_type}|${entity.entity_name.toLowerCase()}`, entity]));
  const nextNumber = {};
  for (const id of [...byId.keys(), ...retired]) {
    const match = /^([A-Z])(\d+)$/.exec(id);
    if (match) nextNumber[match[1]] = Math.max(nextNumber[match[1]] || 0, Number(match[2]));
  }
  const newEntities = [];
  const resolve = (endpoint, recordId) => {
    if (typeof endpoint === 'string') {
      const entity = byId.get(endpoint);
      if (!entity) throw new Error(`${recordId}: unknown entity ${endpoint}`);
      return entity;
    }
    const prefix = PREFIX[endpoint.type];
    if (!prefix || !endpoint.name?.trim()) throw new Error(`${recordId}: bad new entity ${JSON.stringify(endpoint)}`);
    const key = `${endpoint.type}|${endpoint.name.trim().toLowerCase()}`;
    if (byName.has(key)) return byName.get(key);
    nextNumber[prefix] = (nextNumber[prefix] || 0) + 1;
    const entity = {
      entity_id: `${prefix}${String(nextNumber[prefix]).padStart(4, '0')}`,
      entity_type: endpoint.type,
      entity_name: endpoint.name.trim(),
      normalized_name: endpoint.name.trim().toLowerCase(),
      role_or_description: endpoint.description || '',
      affiliation: '',
      prominence_score: '4',
      first_mention_record_id: recordId,
      total_mentions: '0',
      related_entities: '',
      notes: `Added from a reviewed relationship batch, ${date}.`,
    };
    byId.set(entity.entity_id, entity);
    byName.set(key, entity);
    newEntities.push(entity);
    return entity;
  };

  const counters = new Map();
  for (const row of relationships) {
    const match = /_REL_(\d+)$/.exec(row.relationship_id);
    if (match) counters.set(row.source_record_id, Math.max(counters.get(row.source_record_id) || 0, Number(match[1])));
  }
  const newRows = rows.map((row) => {
    const text = records.get(row.record);
    if (text === undefined) throw new Error(`unknown record ${row.record}`);
    if (!row.snippet || !text.includes(row.snippet)) throw new Error(`${row.record}: snippet is not in its text: ${row.snippet}`);
    const rule = registry[row.type];
    if (!rule || rule.status !== 'accepted') throw new Error(`${row.record}: ${row.type} is not an accepted type`);
    const source = resolve(row.source, row.record);
    const target = resolve(row.target, row.record);
    if (source.entity_id === target.entity_id) throw new Error(`${row.record}: self-link on ${source.entity_id}`);
    if (!rule.allowedSourceTypes.includes(source.entity_type) || !rule.allowedTargetTypes.includes(target.entity_type)) {
      throw new Error(`${row.record}: ${row.type} does not allow ${source.entity_type} -> ${target.entity_type}`);
    }
    const n = (counters.get(row.record) || 0) + 1;
    counters.set(row.record, n);
    return {
      relationship_id: `${row.record}_REL_${String(n).padStart(3, '0')}`,
      source_record_id: row.record,
      source_entity_id: source.entity_id,
      source_entity_name: source.entity_name,
      relationship_type: row.type,
      target_entity_id: target.entity_id,
      target_entity_name: target.entity_name,
      context_snippet: row.snippet,
      confidence_score: '0.85',
      extracted_date: date,
    };
  });

  // One mention per record where an entity gains its first relationship.
  const known = new Set(relationships.flatMap((row) => [
    `${row.source_record_id}|${row.source_entity_id}`, `${row.source_record_id}|${row.target_entity_id}`]));
  const mentionsAdded = new Map();
  for (const row of newRows) {
    for (const id of [row.source_entity_id, row.target_entity_id]) {
      const key = `${row.source_record_id}|${id}`;
      if (known.has(key)) continue;
      known.add(key);
      mentionsAdded.set(id, (mentionsAdded.get(id) || 0) + 1);
    }
  }
  for (const entity of newEntities) entity.total_mentions = String(mentionsAdded.get(entity.entity_id));
  return { newEntities, newRows, mentionsAdded };
}

async function main() {
  const batchPath = process.argv[2];
  if (!batchPath) throw new Error('usage: apply-relationship-batch.js <batch module> [--dry-run]');
  const { ROWS, DATE } = await import(pathToFileURL(path.resolve(batchPath)).href);
  const recordTexts = new Map();
  for (const file of [RECORDS_PATH, SOCIAL_PATH]) {
    for (const { record } of loadCsv(readFileSync(file, 'utf-8')).entries) recordTexts.set(record.id, record.raw_text || '');
  }
  const entities = loadCsv(readFileSync(ENTITIES_PATH, 'utf-8'));
  const relationships = loadCsv(readFileSync(RELATIONSHIPS_PATH, 'utf-8'));
  const batchRecords = new Set(ROWS.map((row) => row.record));
  if (batchState(ROWS, relationships.entries.map((entry) => entry.record)) === 'applied') {
    console.log('Nothing to change: this batch is already applied.');
    return;
  }
  // Read only, never rewritten, and LF-delimited unlike the CRLF tables, so a
  // plain parse is enough; the byte-preserving loader expects CRLF records.
  const retired = parse(readFileSync(MERGES_PATH, 'utf-8'), { columns: true }).map((row) => row.retired_id);
  const { newEntities, newRows, mentionsAdded } = planBatch(ROWS, {
    records: recordTexts,
    entities: entities.entries.map((entry) => entry.record),
    relationships: relationships.entries.map((entry) => entry.record),
    retired,
    registry: JSON.parse(readFileSync(REGISTRY_PATH, 'utf-8')).types,
    date: DATE,
  });

  // Existing entities the batch mentions in new records get those mentions added.
  const entityRows = entities.entries.map((entry) => (mentionsAdded.has(entry.record.entity_id)
    ? { ...entry.record, total_mentions: String((Number(entry.record.total_mentions) || 0) + mentionsAdded.get(entry.record.entity_id)) }
    : entry.record));
  const raised = entityRows.filter((row, i) => row !== entities.entries[i].record).length;

  const outputs = [];
  for (const [file, filePath, additions, current] of [
    [entities, ENTITIES_PATH, newEntities, entityRows],
    [relationships, RELATIONSHIPS_PATH, newRows, relationships.entries.map((entry) => entry.record)],
  ]) {
    const raws = file.entries.map((entry, i) => (current[i] === entry.record ? entry.raw : serializeRecord(current[i], file.columns)));
    const expected = [...current];
    for (const addition of additions) {
      const record = Object.fromEntries(file.columns.map((column) => [column, addition[column] ?? '']));
      raws.push(serializeRecord(record, file.columns));
      expected.push(record);
    }
    const text = renderCsv(file, raws);
    const problems = verifyEdit(text, expected, file.columns);
    if (problems.length) throw new Error(`${filePath} did not verify:\n${problems.join('\n')}`);
    outputs.push([filePath, text]);
  }
  console.log(`${path.basename(batchPath)}: ${newRows.length} relationships across ${batchRecords.size} records, ${newEntities.length} new entities`);
  console.log(`  total_mentions raised on ${raised} existing entities`);
  for (const entity of newEntities) console.log(`  new ${entity.entity_id} ${entity.entity_type} ${entity.entity_name}`);
  if (process.argv.includes('--dry-run')) return;
  assertNoPendingCapture(RECORDS_PATH);
  for (const [filePath, text] of outputs) {
    writeFileSync(`${filePath}.tmp`, text, 'utf-8');
    renameSync(`${filePath}.tmp`, filePath);
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
