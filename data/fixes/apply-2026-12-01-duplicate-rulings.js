/**
 * apply-2026-12-01-duplicate-rulings.js
 *
 * Applies the curator's 2026-12-01 rulings on the three duplicate pairs the
 * shared-opening audit left open (issue #864, follow-up 3). Each pair is one
 * work captured twice; the fuller capture stays and the other is retired:
 *
 * - RECORD-00387 (archive.pressthink.org print URL of "He said, she said
 *   journalism", 2009) is retired in favour of RECORD-00700, the live
 *   pressthink.org copy with the fuller text.
 * - RECORD-00068 (Goodreads listing of "What Are Journalists For?", no text) is
 *   retired in favour of RECORD-00069, the AbeBooks listing with the publisher
 *   description.
 * - RECORD-00777 (PBS NewsHour Brief page, 2016-12-08) is retired in favour of
 *   RECORD-00749, the show page of the same segment with the fuller text.
 *
 * This copies apply-2026-08-27-duplicate-adjudication.js, with one change: a
 * related_to link to a retired record now points at the record that stays,
 * instead of being dropped, so a reader still reaches the work.
 *
 * Dropping a record touches three source CSVs, and this does all three in one
 * pass: it removes the rows, drops the dropped ids out of every surviving
 * related_to list, removes the relationships extracted from those records, and
 * then repairs the entity table. An entity that loses all its evidence is
 * removed rather than kept: an entity with no reachable record still shows in
 * the Explorer and opens with zero results (tests/data-integrity.test.js, "does
 * not orphan entities outside the known pre-existing baseline"). An entity that
 * still has evidence keeps its row and has its first mention moved to the
 * earliest record it genuinely appears in.
 *
 * Dropping a record also dates the two curator-maintained graph policy files, so
 * this refreshes both in the same pass: it prunes the relationship-type holds
 * that name a dropped record, and recounts the #737 census the relationship-type
 * registry records against the smaller table. See
 * data/lib/graph-policy-refresh.js.
 *
 * Editing strategy: rows the migration does not change are never re-serialized.
 * See data/lib/csv-record-surgery.js for why that matters -- these CSVs hold
 * bare-LF newlines inside CRLF records, and a full rewrite changes every row's
 * quoting, or worse, bakes in a wrong record structure. Nothing is written until
 * the edited text has been re-parsed and every field of every surviving record
 * matches what this script intended, so a bad edit aborts instead of landing.
 *
 * This does not regenerate the derived JSON or the embeddings. Run, in order:
 *
 *     node data/fixes/apply-2026-12-01-duplicate-rulings.js
 *     npm run build-embeddings
 *     node data/export-archive-data.js
 *     git add -A data && git commit
 *     npm run census:stewardship
 *
 * The census reads the committed source and runtime data and refuses to run on a
 * dirty tree, so it comes after the commit and its two reports go in a second
 * commit. Those five steps reproduce the whole migration; nothing else is edited
 * by hand.
 *
 * Usage: node data/fixes/apply-2026-12-01-duplicate-rulings.js [--dry-run]
 * Re-runs are a no-op: with the records already gone there is nothing to edit.
 */
import { readFileSync, writeFileSync, renameSync } from 'node:fs';
import { assertNoPendingCapture } from '../lib/pending-capture.js';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import {
  loadCsv,
  renderCsv,
  serializeRecord,
  verifyEdit,
} from '../lib/csv-record-surgery.js';
import { unescapeRow } from '../lib/csv-unescape.js';
import {
  pruneRelationshipTypeHolds,
  refreshRelationshipTypeCensus,
} from '../lib/graph-policy-refresh.js';

const DRY_RUN = process.argv.includes('--dry-run');
const DATA_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const RECORDS_PATH = path.join(DATA_DIR, 'archive_records-public.csv');
const RELATIONSHIPS_PATH = path.join(DATA_DIR, 'extracted_relationships.csv');
const ENTITIES_PATH = path.join(DATA_DIR, 'extracted_entities.csv');
const HOLDS_PATH = path.join(DATA_DIR, 'graph-validation-holds.json');
const REGISTRY_PATH = path.join(DATA_DIR, 'relationship-type-registry.json');
// The date the curator ruled, stamped on every census figure this refreshes.
const AS_OF_DATE = '2026-12-01';
// Entities can be first mentioned in a tweet or a Bluesky post, so a first
// mention only counts as dangling when it is in neither source file. Reading
// the records alone would read every social first mention as dangling and move
// it onto an article it was never extracted from.
const SOCIAL_PATH = path.join(DATA_DIR, 'social_posts.csv');

// Each retired record, with the record that stays.
export const DROP_IDS = new Map([
  ['RECORD-00387', 'RECORD-00700'],
  ['RECORD-00068', 'RECORD-00069'],
  ['RECORD-00777', 'RECORD-00749'],
]);

function splitIds(value) {
  return String(value || '')
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean);
}

/**
 * The earliest of a set of records, with the id breaking ties. An undated
 * record sorts last, so a dated one always wins. Same rule as
 * data/prune_orphan_references.py, so the two agree on a replacement.
 */
function earliestRecord(recordIds, dateById) {
  return [...recordIds].sort((a, b) => {
    const dateA = dateById.get(a) || '~';
    const dateB = dateById.get(b) || '~';
    return dateA === dateB ? a.localeCompare(b) : dateA.localeCompare(dateB);
  })[0];
}

/**
 * Apply an edit plan to a loaded CSV.
 *
 * @param {object} file the loadCsv result
 * @param {(record: object) => object|null} plan returns the record's new value,
 *   or null to remove the row. Returning the record unchanged keeps its bytes.
 * @returns {{text: string, expected: object[], removed: number, edited: number}}
 */
function applyPlan(file, plan) {
  const raws = [];
  const expected = [];
  let removed = 0;
  let edited = 0;

  for (const entry of file.entries) {
    const next = plan(entry.record);
    if (next === null) {
      removed++;
      continue;
    }
    if (next === entry.record) {
      raws.push(entry.raw);
      expected.push(entry.record);
      continue;
    }
    raws.push(serializeRecord(next, file.columns));
    expected.push(next);
    edited++;
  }

  return { text: renderCsv(file, raws), expected, removed, edited };
}

/** Validate an edited CSV against the intended records without writing it. */
function validatePlan(filePath, file, result, failures) {
  const problems = verifyEdit(result.text, result.expected, file.columns);
  if (problems.length) {
    failures.push(`${path.basename(filePath)}: ${problems.slice(0, 5).join('; ')}`);
  }
}

/**
 * Write through a same-directory temp file and a rename, so an interrupted run
 * never leaves a half-written file where the archive's only copy used to be.
 */
function writeAtomically(filePath, text) {
  const tmp = `${filePath}.tmp`;
  assertNoPendingCapture(filePath);
  writeFileSync(tmp, text, 'utf-8');
  renameSync(tmp, filePath);
}

/**
 * Bring the two graph policy files back in step with the smaller table.
 *
 * Both are read from disk and written back here rather than left to the curator,
 * because the numbers in them are a count of the relationship rows and nothing
 * else in the repo recounts them.
 */
function refreshGraphPolicy(relationshipRecords, entityRecords, failures) {
  const holds = pruneRelationshipTypeHolds(readFileSync(HOLDS_PATH, 'utf-8'), DROP_IDS.keys());
  for (const problem of holds.problems) failures.push(`graph-validation-holds.json: ${problem}`);

  const registry = JSON.parse(readFileSync(REGISTRY_PATH, 'utf-8'));
  const census = refreshRelationshipTypeCensus(registry, {
    // The census counts values, so it reads the rows the way the site does.
    relationshipRows: relationshipRecords.map(unescapeRow),
    entityRows: entityRecords.map(unescapeRow),
    asOfDate: AS_OF_DATE,
  });
  for (const problem of census.problems) {
    failures.push(`relationship-type-registry.json: ${problem}`);
  }

  return { holds, census };
}

function main() {
  const failures = [];

  const records = loadCsv(readFileSync(RECORDS_PATH, 'utf-8'));
  const social = loadCsv(readFileSync(SOCIAL_PATH, 'utf-8'));

  const missing = [...DROP_IDS.keys()].filter(
    (id) => !records.entries.some((entry) => entry.record.id === id),
  );
  const alreadyDone = missing.length === DROP_IDS.size;

  const recordPlan = applyPlan(records, (record) => {
    if (DROP_IDS.has(record.id)) return null;
    const related = splitIds(record.related_to);
    if (!related.some((id) => DROP_IDS.has(id))) return record;
    // Point a link to a retired record at the record that stays, once, and never
    // at the record itself.
    const kept = [];
    for (const id of related.map((value) => DROP_IDS.get(value) || value)) {
      if (id !== record.id && !kept.includes(id)) kept.push(id);
    }
    return { ...record, related_to: kept.join(', ') };
  });

  // The ids a first mention or a relationship may still point at, once the three
  // records are gone.
  const validIds = new Set(recordPlan.expected.map((record) => record.id));
  for (const entry of social.entries) validIds.add(entry.record.id);
  const dateById = new Map(
    [...recordPlan.expected, ...social.entries.map((entry) => entry.record)].map((record) => [
      record.id,
      record.publication_date || '',
    ]),
  );

  const relationships = loadCsv(readFileSync(RELATIONSHIPS_PATH, 'utf-8'));
  const droppedEndpoints = new Set();
  const evidenceByEntity = new Map();
  for (const { record } of relationships.entries) {
    const endpoints = [record.source_entity_id, record.target_entity_id].filter(Boolean);
    if (DROP_IDS.has(record.source_record_id)) {
      for (const id of endpoints) droppedEndpoints.add(id);
      continue;
    }
    if (!validIds.has(record.source_record_id)) continue;
    for (const id of endpoints) {
      if (!evidenceByEntity.has(id)) evidenceByEntity.set(id, new Set());
      evidenceByEntity.get(id).add(record.source_record_id);
    }
  }

  const relationshipPlan = applyPlan(relationships, (record) =>
    DROP_IDS.has(record.source_record_id) ? null : record,
  );

  const entities = loadCsv(readFileSync(ENTITIES_PATH, 'utf-8'));
  const entityPlan = applyPlan(entities, (record) => {
    const entityId = record.entity_id;
    const firstMention = record.first_mention_record_id;
    const dangling = Boolean(firstMention) && !validIds.has(firstMention);
    const hasEvidence = evidenceByEntity.has(entityId);
    if (!hasEvidence && (droppedEndpoints.has(entityId) || dangling)) return null;
    if (!dangling) return record;
    return {
      ...record,
      first_mention_record_id: earliestRecord(evidenceByEntity.get(entityId), dateById),
    };
  });

  // Validate every planned output before writing the first one. These are
  // canonical source files: a late failure in the relationship CSV or either
  // policy file must not leave an earlier successful edit partially applied.
  validatePlan(RECORDS_PATH, records, recordPlan, failures);
  validatePlan(RELATIONSHIPS_PATH, relationships, relationshipPlan, failures);
  validatePlan(ENTITIES_PATH, entities, entityPlan, failures);

  // Counted against the rows that survive, not the rows on disk, so a dry run
  // reports the same census a real run would write.
  const policy = refreshGraphPolicy(relationshipPlan.expected, entityPlan.expected, failures);

  if (failures.length) {
    console.error('\nValidation failed; no files were written.');
    for (const failure of failures) console.error(`  - ${failure}`);
    process.exit(1);
  }

  if (!DRY_RUN) {
    writeAtomically(RECORDS_PATH, recordPlan.text);
    writeAtomically(RELATIONSHIPS_PATH, relationshipPlan.text);
    writeAtomically(ENTITIES_PATH, entityPlan.text);
    if (policy.holds.removed.length) writeAtomically(HOLDS_PATH, policy.holds.text);
    if (policy.census.changes.length) {
      writeAtomically(REGISTRY_PATH, `${JSON.stringify(policy.census.registry, null, 2)}\n`);
    }
  }

  console.log(`\nDuplicate rulings migration${DRY_RUN ? ' (dry run)' : ''}`);
  if (alreadyDone) console.log('  the three records are already gone; nothing to do');
  else if (missing.length) console.log(`  not in the CSV, skipped: ${missing.join(', ')}`);
  console.log(`  records removed        : ${recordPlan.removed}`);
  console.log(`  record rows edited     : ${recordPlan.edited}`);
  console.log(`  relationships removed  : ${relationshipPlan.removed}`);
  console.log(`  entities removed       : ${entityPlan.removed}`);
  console.log(`  entity rows edited     : ${entityPlan.edited}`);
  console.log(`  graph holds pruned     : ${policy.holds.removed.length}`);
  console.log(`  registry counts redone : ${policy.census.changes.length}`);
  for (const change of policy.census.changes) console.log(`    - ${change}`);

}

// Run only as a command, so a test can import DROP_IDS without migrating data.
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
