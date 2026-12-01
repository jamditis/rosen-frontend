/**
 * fix-2026-11-benson-interview-text.js
 *
 * Restores the Rodney Benson interview to RECORD-00162 and moves the Rutten
 * graph to the record it describes. This is follow-up 1 of the shared-opening
 * audit (issue #864, docs/research/2026-11-shared-opening-raw-text-audit.md).
 *
 * RECORD-00162, "Special to PressThink: Interview With Rodney Benson on
 * Journalism, French and American Style" (2003-12-05), stored the body of the
 * Tim Rutten post, which is RECORD-00161. The #959 fix copied that body onto
 * RECORD-00161 but left RECORD-00162 alone, because the interview was not in
 * the repository and the Rutten relationships were filed under RECORD-00162.
 *
 * The interview comes from the record's own URL. archive.pressthink.org still
 * serves it over plain HTTP (the host's TLS certificate is broken, see
 * CLAUDE.md), and the page is ISO-8859-1 with Windows-1252 quotes. The caller
 * saves the page and passes it with --html; the script refuses any copy whose
 * SHA-256 differs from the one checked on 2026-11-30.
 *
 * Changes, each made only while the files still hold what the audit found:
 * 1. RECORD-00162 raw_text becomes the interview, from the post title to its
 *    "Posted by" line. Its pull_quote, which quoted the Rutten post, becomes a
 *    line from the interview. Its notes record the capture checksum.
 * 2. RECORD-00162_REL_001 to _008 quote the Rutten post, so they move to
 *    RECORD-00161 as RECORD-00161_REL_011 to _017 (there is no _004).
 * 3. RECORD-00161_REL_004, _009 and _010 quote the blog sidebar (Walter
 *    Pincus, Len Downie, Jim Brady), not the post, so they are removed. That
 *    leaves O0412 "Newsroom", read from the sidebar headline "Walter Pincus
 *    Rips into Newsroom Neutrality", with no relationship and no record, so it
 *    is removed too, as the 9c cleanup removed entities with no evidence.
 * 4. Five entities first seen in the Rutten text name RECORD-00162 as their
 *    first mention. That text is now RECORD-00161's, so they point there.
 * 5. RECORD-00162 gets nine relationships written from the interview text,
 *    numbered from _009 so no retired relationship ID is reused, plus the four
 *    entities they need.
 *
 * Rows the fix does not change keep their bytes; see data/lib/csv-record-surgery.js.
 * This does not regenerate the derived JSON.
 *
 * Usage: node data/fixes/fix-2026-11-benson-interview-text.js --html PATH [--dry-run]
 */
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync, renameSync } from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import { assertNoPendingCapture } from '../lib/pending-capture.js';
import { loadCsv, renderCsv, serializeRecord, verifyEdit } from '../lib/csv-record-surgery.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const RECORDS_PATH = path.join(ROOT, 'data', 'archive_records-public.csv');
const ENTITIES_PATH = path.join(ROOT, 'data', 'extracted_entities.csv');
const RELATIONSHIPS_PATH = path.join(ROOT, 'data', 'extracted_relationships.csv');

const SOURCE_URL = 'http://archive.pressthink.org/2003/12/05/benson_interview.html';
const SOURCE_SHA256 = 'db479cb72bd8e135214b4afc6c043418a695439dd3ef20e41c04a1de1006044c';
const CHECKED = '2026-11-30';
const RUTTEN_OPENING =
  'Tim Rutten of the LA Times has big problems with the new ombudsman at the New York Times.';
const INTERVIEW_OPENING =
  'Special to PressThink: Interview With Rodney Benson on Journalism, French and American Style';
const PULL_QUOTE =
  'The French show that a journalism of ideas doesn’t have to be boring, in fact, the opposite!';
const SIDEBAR_RELATIONSHIPS = ['RECORD-00161_REL_004', 'RECORD-00161_REL_009', 'RECORD-00161_REL_010'];
// Tim Rutten, William Safire, Disclosure, the Jason Blair scandal, and Okrent's first column.
const RUTTEN_ENTITIES = ['P0604', 'P0605', 'C0540', 'E0063', 'W0143'];
const SIDEBAR_ONLY_ENTITY = 'O0412';

const ENTITY_NOTE = `Added from the RECORD-00162 interview text, ${CHECKED}.`;
const NEW_ENTITIES = [
  ['P2719', 'Person', 'Rodney Benson', 'rodney benson', 'Sociologist of journalism', 'NYU', '6', 'RECORD-00162', '1', 'Jay Rosen; Pierre Bourdieu; Le Monde', ENTITY_NOTE],
  ['P2720', 'Person', 'Pierre Bourdieu', 'pierre bourdieu', 'French sociologist', '', '6', 'RECORD-00162', '1', 'Rodney Benson', ENTITY_NOTE],
  ['O2251', 'Organization', 'Le Figaro', 'le figaro', 'French national daily newspaper', '', '5', 'RECORD-00162', '1', 'Le Monde; Rodney Benson', ENTITY_NOTE],
  ['W1267', 'Work', 'Bourdieu and the Journalistic Field', 'bourdieu and the journalistic field', 'Book co-edited by Rodney Benson and Erik Neveu', 'Polity Press', '6', 'RECORD-00162', '1', 'Rodney Benson; Pierre Bourdieu', ENTITY_NOTE],
];

// [source id, source name, type, target id, target name, snippet quoted from the interview]
const INTERVIEW_RELATIONSHIPS = [
  ['P2719', 'Rodney Benson', 'Affiliated With', 'O0049', 'NYU',
    'Rodney Benson teaches in the Department of Culture and Communication at NYU.'],
  ['W1267', 'Bourdieu and the Journalistic Field', 'Authored By', 'P2719', 'Rodney Benson',
    'He is the author of numerous articles on the French and American press, also co-editor with Erik Neveu of the forthcoming Bourdieu and the Journalistic Field (Polity Press).'],
  ['P0005', 'Jay Rosen', 'Discusses', 'P2719', 'Rodney Benson',
    'A scholar immersed in a comparative study of the French and American press unfolds some of the key differences.'],
  ['P2719', 'Rodney Benson', 'Discusses', 'O1428', 'Le Monde',
    'The French show that a journalism of ideas doesn’t have to be boring, in fact, the opposite! To my mind, tabloid-format newspapers like Le Monde and Libération mix genres that for too long have been kept distinct in the United States'],
  ['P2719', 'Rodney Benson', 'Discusses', 'O2251', 'Le Figaro',
    'Sure, the socialists might be referred to with a sneer in the conservative columns of Le Figaro, but they are certainly not shut out entirely.'],
  ['P2719', 'Rodney Benson', 'Cites', 'P2720', 'Pierre Bourdieu',
    'So this particular historical constitution of what the French sociologist Pierre Bourdieu calls the journalistic “field” explains a great deal about the French press'],
  ['P2719', 'Rodney Benson', 'Cites', 'P0178', 'Herbert Gans',
    'Sociologist Herbert Gans, who wrote the classic newsroom organizational study Deciding What’s News, has said that the American press could do more to promote democracy if it were less concerned with objectivity, and more concerned with presenting multiple viewpoints.'],
  ['W0032', 'Deciding What\'s News', 'Authored By', 'P0178', 'Herbert Gans',
    'Sociologist Herbert Gans, who wrote the classic newsroom organizational study Deciding What’s News'],
  ['P2719', 'Rodney Benson', 'Criticizes', 'C0239', 'Public Sphere',
    'The French case also shows that Habermas’s notion of the “public sphere”—in which cool, critical reason is supposed to replace emotion—sets up an impossible, perhaps even a negative ideal.'],
];

function argValue(flag) {
  const index = process.argv.indexOf(flag);
  return index > 0 ? process.argv[index + 1] : undefined;
}

/** The interview body: from the post title through its "Posted by" line. */
export function interviewText(htmlBytes) {
  const page = new TextDecoder('windows-1252').decode(htmlBytes);
  const start = page.indexOf('<div class="date">');
  const end = page.indexOf('<div class="comments-head">');
  if (start < 0 || end < start) throw new Error('the page no longer has the expected post markup');
  const section = page.slice(start, end);
  // The post holds no script or style; a page that gains one is not the checked copy.
  const lower = section.toLowerCase();
  if (lower.includes('<script') || lower.includes('<style')) {
    throw new Error('the post section holds a script or style element');
  }
  let markup = section
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|h\d|blockquote|li|div)>/gi, '\n\n');
  // Strip until nothing changes, so a tag rebuilt by one pass is caught by the next.
  let previous;
  do {
    previous = markup;
    markup = markup.replace(/<[^>]*>/g, '');
  } while (markup !== previous);
  // &lt; and &gt; stay encoded, so decoding cannot create a tag; the check below
  // refuses any entity left undecoded.
  const text = markup
    .replace(/&#(\d+);/g, (_, code) => String.fromCodePoint(Number(code)))
    .replace(/&quot;/g, '"').replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/\r/g, '')
    .replace(/[ \t]+/g, ' ')
    .replace(/ *\n */g, '\n')
    .split(/\n{2,}/)
    .map((block) => block.split('\n').filter((line) => line.trim() !== 'Print').join('\n').trim())
    .filter(Boolean);
  if (text[0] !== 'December 5, 2003' || text[1] !== INTERVIEW_OPENING) {
    throw new Error('the post does not open with the expected date and title');
  }
  const body = text.slice(1).join('\n\n');
  if (!body.endsWith('Posted by Jay Rosen at December 5, 2003 6:26 PM')) {
    throw new Error('the post does not end with its byline');
  }
  if (/&[a-z]+;|�|[<>]/.test(body)) throw new Error('the body still holds markup or an undecoded character');
  return body;
}

function writeVerified(filePath, file, raws, expected) {
  const text = renderCsv(file, raws);
  const problems = verifyEdit(text, expected, file.columns);
  if (problems.length) throw new Error(`${filePath} did not verify:\n${problems.join('\n')}`);
  return text;
}

function appendRows(file, raws, expected, rows) {
  for (const values of rows) {
    const record = Object.fromEntries(file.columns.map((column, i) => [column, values[i]]));
    raws.push(serializeRecord(record, file.columns));
    expected.push(record);
  }
}

function main() {
  const htmlPath = argValue('--html');
  if (!htmlPath) throw new Error('usage: --html PATH [--dry-run]');
  const html = readFileSync(htmlPath);
  const sha256 = createHash('sha256').update(html).digest('hex');
  if (sha256 !== SOURCE_SHA256) throw new Error(`capture sha256 ${sha256} is not the checked copy`);
  const body = interviewText(html);

  const records = loadCsv(readFileSync(RECORDS_PATH, 'utf-8'));
  const benson = records.entries.find((entry) => entry.record.id === 'RECORD-00162');
  if (!benson.record.raw_text.startsWith(RUTTEN_OPENING)) {
    console.log('Nothing to change: RECORD-00162 no longer holds the Rutten post.');
    return;
  }
  if (benson.record.url !== SOURCE_URL) throw new Error('RECORD-00162 has a different URL');
  const note = `[${CHECKED}] raw_text and pull_quote replaced with the interview from a live capture `
    + `of ${SOURCE_URL} (html_sha256_12=${sha256.slice(0, 12)}); they held the Rutten post, `
    + 'which is RECORD-00161 (issue #864).';
  const nextBenson = {
    ...benson.record,
    raw_text: body,
    pull_quote: PULL_QUOTE,
    notes: `${benson.record.notes} | ${note}`,
  };
  const recordRaws = [];
  const recordExpected = [];
  for (const entry of records.entries) {
    const changed = entry === benson;
    recordRaws.push(changed ? serializeRecord(nextBenson, records.columns) : entry.raw);
    recordExpected.push(changed ? nextBenson : entry.record);
  }

  const relationships = loadCsv(readFileSync(RELATIONSHIPS_PATH, 'utf-8'));
  const relRaws = [];
  const relExpected = [];
  const moved = [];
  const removed = [];
  const existingIds = new Set(relationships.entries.map((entry) => entry.record.relationship_id));
  for (const entry of relationships.entries) {
    const row = entry.record;
    if (SIDEBAR_RELATIONSHIPS.includes(row.relationship_id)) {
      removed.push(row.relationship_id);
      continue;
    }
    const match = /^RECORD-00162_REL_(\d{3})$/.exec(row.relationship_id);
    if (match) {
      const number = Number(match[1]);
      if (number > 8) throw new Error(`unexpected ${row.relationship_id}; the audit listed _001 to _008`);
      const next = {
        ...row,
        relationship_id: `RECORD-00161_REL_${String(number + 10 - (number > 4 ? 1 : 0)).padStart(3, '0')}`,
        source_record_id: 'RECORD-00161',
      };
      if (existingIds.has(next.relationship_id)) throw new Error(`${next.relationship_id} already exists`);
      moved.push(`${row.relationship_id} -> ${next.relationship_id}`);
      relRaws.push(serializeRecord(next, relationships.columns));
      relExpected.push(next);
      continue;
    }
    relRaws.push(entry.raw);
    relExpected.push(row);
  }
  if (moved.length !== 7 || removed.length !== 3) {
    throw new Error(`expected to move 7 and remove 3 relationships, got ${moved.length} and ${removed.length}`);
  }
  appendRows(relationships, relRaws, relExpected, INTERVIEW_RELATIONSHIPS.map(
    ([source, sourceName, type, target, targetName, snippet], i) => {
      if (!body.includes(snippet)) throw new Error(`snippet ${i + 1} is not in the interview text`);
      return [`RECORD-00162_REL_${String(9 + i).padStart(3, '0')}`, 'RECORD-00162', source, sourceName,
        type, target, targetName, snippet, '0.95', CHECKED];
    },
  ));

  const entities = loadCsv(readFileSync(ENTITIES_PATH, 'utf-8'));
  const known = new Set(entities.entries.map((entry) => entry.record.entity_id));
  for (const [id] of NEW_ENTITIES) if (known.has(id)) throw new Error(`${id} already exists`);
  for (const [, , , target] of INTERVIEW_RELATIONSHIPS) {
    if (!known.has(target) && !NEW_ENTITIES.some(([id]) => id === target)) throw new Error(`unknown entity ${target}`);
  }
  const entityRaws = [];
  const entityExpected = [];
  const repointed = [];
  const stillCited = relExpected.some(
    (row) => row.source_entity_id === SIDEBAR_ONLY_ENTITY || row.target_entity_id === SIDEBAR_ONLY_ENTITY,
  );
  if (stillCited) throw new Error(`${SIDEBAR_ONLY_ENTITY} is still cited; it is not sidebar-only`);
  let droppedEntity = false;
  for (const entry of entities.entries) {
    const row = entry.record;
    if (row.entity_id === SIDEBAR_ONLY_ENTITY) {
      if (row.entity_name !== 'Newsroom' || row.first_mention_record_id !== 'RECORD-00161') {
        throw new Error(`${SIDEBAR_ONLY_ENTITY} is not the sidebar Newsroom entity`);
      }
      droppedEntity = true;
      continue;
    }
    if (RUTTEN_ENTITIES.includes(row.entity_id) && row.first_mention_record_id === 'RECORD-00162') {
      const next = { ...row, first_mention_record_id: 'RECORD-00161' };
      repointed.push(row.entity_id);
      entityRaws.push(serializeRecord(next, entities.columns));
      entityExpected.push(next);
      continue;
    }
    entityRaws.push(entry.raw);
    entityExpected.push(row);
  }
  if (!droppedEntity) throw new Error(`${SIDEBAR_ONLY_ENTITY} was not found`);
  if (repointed.length !== RUTTEN_ENTITIES.length) {
    throw new Error(`expected to re-point ${RUTTEN_ENTITIES.length} entities, found ${repointed.join(', ')}`);
  }
  appendRows(entities, entityRaws, entityExpected, NEW_ENTITIES);

  const outputs = [
    [RECORDS_PATH, writeVerified(RECORDS_PATH, records, recordRaws, recordExpected)],
    [RELATIONSHIPS_PATH, writeVerified(RELATIONSHIPS_PATH, relationships, relRaws, relExpected)],
    [ENTITIES_PATH, writeVerified(ENTITIES_PATH, entities, entityRaws, entityExpected)],
  ];
  console.log(`RECORD-00162: raw_text ${benson.record.raw_text.length} -> ${body.length} chars`);
  console.log(`Moved ${moved.join(', ')}`);
  console.log(`Removed ${removed.join(', ')}`);
  console.log(`First mention moved to RECORD-00161: ${repointed.join(', ')}`);
  console.log(`Removed entity ${SIDEBAR_ONLY_ENTITY}, which had no evidence left`);
  console.log(`Added ${INTERVIEW_RELATIONSHIPS.length} relationships and ${NEW_ENTITIES.length} entities`);
  if (process.argv.includes('--dry-run')) {
    console.log('Dry run: nothing written.');
    return;
  }
  assertNoPendingCapture(RECORDS_PATH);
  for (const [filePath, text] of outputs) {
    writeFileSync(`${filePath}.tmp`, text, 'utf-8');
    renameSync(`${filePath}.tmp`, filePath);
  }
  console.log('Wrote the records, relationships, and entities CSVs.');
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
