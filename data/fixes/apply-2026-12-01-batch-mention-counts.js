/**
 * apply-2026-12-01-batch-mention-counts.js
 *
 * Relationship batches 01 to 04 (data/fixes/relationship-batches/) and the
 * stub-record relationships (apply-2026-12-01-stub-relationships.js) linked
 * entities in records where they had no relationship yet, but left
 * total_mentions as it was. So Black Entertainment Television, linked in four
 * records, kept a count of 1. The applier now adds one mention for each such
 * record (planBatch's mentionsAdded); this brings the earlier rows in line.
 *
 * The rule, applied when this table was made from the 2026-12-01 relationship
 * rows: an existing entity gains one mention for each record where a 2026-12-01
 * row gave it its first relationship. An entity those fixes created
 * (notes "Added from a stub record" or "Added from a reviewed relationship
 * batch") is set to the number of such records, since it started at 1 for its
 * first. An entity changes only while it still holds the "from" count. A count
 * at or above "to" is already corrected: later batches only add mentions, so a
 * rerun after them changes nothing too. A count between the two is refused.
 *
 * Rows the fix does not change keep their bytes; see data/lib/csv-record-surgery.js.
 * This does not regenerate the derived JSON.
 *
 * Usage: node data/fixes/apply-2026-12-01-batch-mention-counts.js [--dry-run]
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

/**
 * What the repair does to one entity: 'apply' at the "from" count, 'done' at or
 * above "to" (corrected, perhaps raised again by a later batch). Anything else
 * is a state this repair does not understand, so it throws.
 */
export function correctionFor(current, from, to) {
  if (current === from) return 'apply';
  if (Number(current) >= Number(to)) return 'done';
  throw new Error(`total_mentions is ${current}, expected ${from}, or ${to} or more`);
}

// [entity_id, from, to]
export const COUNTS = [
  ['C0042', '8', '9'], // Citizens agenda
  ['C0047', '15', '17'], // Public Journalism
  ['C0372', '1', '2'], // Hyperlocal journalism
  ['C0586', '1', '2'], // Crowdsourced Journalism
  ['C0614', '1', '2'], // Ethic of the Link
  ['O0002', '190', '195'], // The New York Times
  ['O0003', '16', '17'], // PBS
  ['O0015', '68', '70'], // CNN
  ['O0023', '146', '147'], // The Washington Post
  ['O0033', '253', '257'], // PressThink
  ['O0034', '23', '24'], // The Huffington Post
  ['O0049', '71', '76'], // NYU
  ['O0068', '7', '8'], // Reuters
  ['O0115', '6', '7'], // ProPublica
  ['O0158', '15', '16'], // The Guardian
  ['O0179', '3', '40'], // Studio 20
  ['O0213', '3', '4'], // The Economist
  ['O0214', '8', '9'], // New York Daily News
  ['O0304', '7', '8'], // Poynter
  ['O0456', '25', '26'], // NewAssignment.Net
  ['O0568', '1', '2'], // Roanoke Times
  ['O0736', '1', '3'], // The Village Voice
  ['O1142', '1', '2'], // All Things Considered
  ['P0005', '378', '417'], // Jay Rosen
  ['P0010', '65', '66'], // Jeff Jarvis
  ['P0030', '34', '35'], // Bill Keller
  ['P0109', '3', '4'], // Soledad O'Brien
  ['P0163', '2', '3'], // Davis 'Buzz' Merritt
  ['P0168', '1', '2'], // Jake Tapper
  ['P0290', '25', '30'], // Dave Winer
  ['P0305', '1', '2'], // Matylda Czarnecka
  ['P0306', '1', '2'], // Anjali Mullany
  ['P0310', '2', '3'], // Clay Shirky
  ['P0762', '7', '8'], // David Carr
  ['P1225', '1', '11'], // Jason Samuels
  ['P1226', '1', '2'], // Yvonne Latty
  ['P1313', '4', '5'], // Clark Hoyt
  ['P1358', '1', '2'], // Bob Giles
  ['P1836', '1', '2'], // Steve Myers
  ['P1838', '2', '3'], // Matt Thompson
  ['P1839', '1', '2'], // Tristan Harris
  ['P2164', '1', '2'], // Bill Adair
  ['W0057', '1', '2'], // The Impossible Press
  ['W0059', '2', '3'], // The Local – East Village
  ['O1313', '1', '12'], // New York University
  ['C0666', '1', '2'], // Stakes coverage
  ['C0777', '1', '2'], // Climate change
  ['O1476', '1', '2'], // New York University Department of Journalism
  ['O1502', '1', '2'], // ABC
  ['P2515', '1', '2'], // Tim Stenovec
  ['C1047', '1', '2'], // Explainer journalism
  ['E0352', '1', '2'], // SXSW 2010 panel on the future of context
  ['P2575', '1', '2'], // Jennifer Preston
  ['C1082', '1', '2'], // Fact-checking Sunday shows
  ['O1616', '1', '2'], // Project on Public Life and the Press
  ['O1649', '1', '2'], // MSNBC.com
  ['C1200', '1', '2'], // Read-write Web
  ['O1737', '1', '2'], // Rebooting the News
  ['W1039', '1', '5'], // Rebooting the News
  ['W1043', '1', '2'], // National Explainer
  ['W1070', '1', '2'], // The Colbert Report
  ['W1269', '1', '2'], // My Water’s On Fire Tonight (The Fracking Song)
  ['P2726', '1', '2'], // Dean Olsher
  ['W1271', '1', '2'], // Heart of the City
  ['O2255', '1', '4'], // Black Entertainment Television
  ['P2728', '1', '2'], // James Matthews
  ['O2258', '1', '2'], // Overseas Press Club Foundation
  ['P2729', '1', '2'], // Suemedha Sood
];

function main() {
  const entities = loadCsv(readFileSync(ENTITIES_PATH, 'utf-8'));
  const byId = new Map(entities.entries.map((entry) => [entry.record.entity_id, entry]));
  const updates = new Map();
  for (const [id, from, to] of COUNTS) {
    const entry = byId.get(id);
    if (!entry) throw new Error(`unknown entity ${id}`);
    let action;
    try {
      action = correctionFor(entry.record.total_mentions, from, to);
    } catch (error) {
      throw new Error(`${id} ${error.message}`);
    }
    if (action === 'apply') updates.set(entry, { ...entry.record, total_mentions: to });
  }
  if (updates.size === 0) {
    console.log('Nothing to change: every count is already corrected.');
    return;
  }
  const raws = entities.entries.map((entry) => (updates.has(entry) ? serializeRecord(updates.get(entry), entities.columns) : entry.raw));
  const expected = entities.entries.map((entry) => updates.get(entry) || entry.record);
  const text = renderCsv(entities, raws);
  const problems = verifyEdit(text, expected, entities.columns);
  if (problems.length) throw new Error(`edit did not verify, nothing written:\n${problems.join('\n')}`);

  console.log(`total_mentions corrected on ${updates.size} entities`);
  if (process.argv.includes('--dry-run')) {
    console.log('Dry run: nothing written.');
    return;
  }
  assertNoPendingCapture(RECORDS_PATH);
  writeFileSync(`${ENTITIES_PATH}.tmp`, text, 'utf-8');
  renameSync(`${ENTITIES_PATH}.tmp`, ENTITIES_PATH);
  console.log(`Wrote ${ENTITIES_PATH}`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
