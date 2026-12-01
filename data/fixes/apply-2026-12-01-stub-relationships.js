/**
 * apply-2026-12-01-stub-relationships.js
 *
 * Writes relationships for the eight curated articles that had text but none,
 * so the Explorer can reach them from the people and works they name. The
 * curator approved agent-written rows with a spot-check (2026-12-01).
 *
 * The eight are short stubs (a retirement note, a placeholder post, and
 * metadata-only captures). Each row quotes its record's own text word for
 * word, and each pairing must be one the relationship-type registry allows;
 * otherwise nothing is written. Five entities the stubs name are added.
 *
 * Rows the fix does not change keep their bytes; see data/lib/csv-record-surgery.js.
 * Re-runs are a no-op.
 *
 * Usage: node data/fixes/apply-2026-12-01-stub-relationships.js [--dry-run]
 */
import { readFileSync, writeFileSync, renameSync } from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import { assertNoPendingCapture } from '../lib/pending-capture.js';
import { loadCsv, renderCsv, serializeRecord, verifyEdit } from '../lib/csv-record-surgery.js';

const DATA = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const RECORDS_PATH = path.join(DATA, 'archive_records-public.csv');
const ENTITIES_PATH = path.join(DATA, 'extracted_entities.csv');
const RELATIONSHIPS_PATH = path.join(DATA, 'extracted_relationships.csv');
const REGISTRY_PATH = path.join(DATA, 'relationship-type-registry.json');
const DATE = '2026-12-01';
const NOTE = `Added from a stub record, ${DATE}.`;

export const NEW_ENTITIES = [
  ['O2252', 'Organization', 'Cascadia Daily News', 'cascadia daily news', 'Bellingham, Washington, news organization', '', '5', 'RECORD-00911', '1', 'Jon Bauer', NOTE],
  ['P2721', 'Person', 'Jon Bauer', 'jon bauer', 'Journalist', 'Cascadia Daily News', '4', 'RECORD-00911', '1', 'Cascadia Daily News', NOTE],
  ['O2253', 'Organization', 'Carnegie Council for Ethics in International Affairs', 'carnegie council for ethics in international affairs', 'Ethics nonprofit and video publisher', '', '4', 'RECORD-00915', '1', 'Jay Rosen', NOTE],
  ['P2722', 'Person', 'Brian Morrissey', 'brian morrissey', 'Host of The Rebooting Show', 'The Rebooting', '4', 'RECORD-00916', '1', 'Jay Rosen', NOTE],
  ['P2723', 'Person', 'Ben Orner', 'ben orner', 'Journalist', 'Roanoke Times', '4', 'RECORD-00917', '1', 'Roanoke Times', NOTE],
];

// [record, source id, source name, type, target id, target name, snippet]
export const ROWS = [
  ['RECORD-00600', 'P0005', 'Jay Rosen', 'Affiliated With', 'O0049', 'NYU', 'I am retiring from the blog—and from NYU.'],
  ['RECORD-00600', 'P0005', 'Jay Rosen', 'Affiliated With', 'O0033', 'PressThink', 'This will be my last post at PressThink.'],
  ['RECORD-00636', 'P0005', 'Jay Rosen', 'Discusses', 'C0777', 'Climate change', 'the limited role that journalism can play in “solving” big public problems like, say, climate change'],
  ['RECORD-00911', 'P0005', 'Jay Rosen', 'Originated By', 'C0042', 'Citizens agenda', 'Citizens Agenda is a reporting process developed by New York University journalism professor and media critic Jay Rosen.'],
  ['RECORD-00911', 'P2721', 'Jon Bauer', 'Affiliated With', 'O2252', 'Cascadia Daily News', 'Help CDN pin down candidates on issues that matter to you'],
  ['RECORD-00913', 'W0057', 'The Impossible Press', 'Authored By', 'P0005', 'Jay Rosen', 'About Jay Rosen’s 1986 PhD dissertation, “The Impossible Press”'],
  ['RECORD-00914', 'P0005', 'Jay Rosen', 'Affiliated With', 'O1737', 'Rebooting the News', 'Authors: Jay Rosen; Dave Winer'],
  ['RECORD-00914', 'P0290', 'Dave Winer', 'Affiliated With', 'O1737', 'Rebooting the News', 'Authors: Jay Rosen; Dave Winer'],
  ['RECORD-00915', 'P0005', 'Jay Rosen', 'Affiliated With', 'O2253', 'Carnegie Council for Ethics in International Affairs', 'Publisher: Carnegie Council for Ethics in International Affairs'],
  ['RECORD-00916', 'P0005', 'Jay Rosen', 'Affiliated With', 'O0049', 'NYU', 'NYU’s Jay Rosen on why news needs subsidies'],
  ['RECORD-00916', 'P2722', 'Brian Morrissey', 'Mentions', 'P0005', 'Jay Rosen', 'Host: Brian Morrissey\nGuest: Jay Rosen'],
  ['RECORD-00917', 'P2723', 'Ben Orner', 'Affiliated With', 'O0568', 'Roanoke Times', 'Inform Roanoke Times coverage'],
];

function main() {
  const records = new Map(loadCsv(readFileSync(RECORDS_PATH, 'utf-8')).entries.map((entry) => [entry.record.id, entry.record]));
  const registry = JSON.parse(readFileSync(REGISTRY_PATH, 'utf-8')).types;
  const entities = loadCsv(readFileSync(ENTITIES_PATH, 'utf-8'));
  const relationships = loadCsv(readFileSync(RELATIONSHIPS_PATH, 'utf-8'));
  if (relationships.entries.some((entry) => entry.record.source_record_id === 'RECORD-00600')) {
    console.log('Nothing to change: the stub relationships are already in place.');
    return;
  }
  const typeOf = new Map(entities.entries.map((entry) => [entry.record.entity_id, entry.record.entity_type]));
  for (const [id, type] of NEW_ENTITIES) {
    if (typeOf.has(id)) throw new Error(`${id} already exists`);
    typeOf.set(id, type);
  }
  const counters = new Map();
  const newRows = ROWS.map(([recordId, source, sourceName, type, target, targetName, snippet]) => {
    if (!records.get(recordId).raw_text.includes(snippet)) throw new Error(`${recordId}: snippet is not in its text: ${snippet}`);
    const rule = registry[type];
    if (!rule?.allowedSourceTypes.includes(typeOf.get(source)) || !rule.allowedTargetTypes.includes(typeOf.get(target))) {
      throw new Error(`${recordId}: ${type} does not allow ${typeOf.get(source)} -> ${typeOf.get(target)}`);
    }
    const n = (counters.get(recordId) || 0) + 1;
    counters.set(recordId, n);
    return [`${recordId}_REL_${String(n).padStart(3, '0')}`, recordId, source, sourceName, type, target, targetName, snippet, '0.9', DATE];
  });

  const outputs = [];
  for (const [file, filePath, rows] of [[entities, ENTITIES_PATH, NEW_ENTITIES], [relationships, RELATIONSHIPS_PATH, newRows]]) {
    const raws = file.entries.map((entry) => entry.raw);
    const expected = file.entries.map((entry) => entry.record);
    for (const values of rows) {
      const record = Object.fromEntries(file.columns.map((column, i) => [column, values[i]]));
      raws.push(serializeRecord(record, file.columns));
      expected.push(record);
    }
    const text = renderCsv(file, raws);
    const problems = verifyEdit(text, expected, file.columns);
    if (problems.length) throw new Error(`${filePath} did not verify:\n${problems.join('\n')}`);
    outputs.push([filePath, text]);
  }
  console.log(`Adding ${NEW_ENTITIES.length} entities and ${newRows.length} relationships across ${counters.size} records`);
  if (process.argv.includes('--dry-run')) return;
  assertNoPendingCapture(RECORDS_PATH);
  for (const [filePath, text] of outputs) {
    writeFileSync(`${filePath}.tmp`, text, 'utf-8');
    renameSync(`${filePath}.tmp`, filePath);
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
