/**
 * apply-2026-12-01-capture-chrome-trim.js
 *
 * Trims Wayback page chrome out of raw_text on the records the shared-opening
 * audit found holding a whole Wayback page (issue #864, follow-up 4). The
 * curator approved trimming with a spot-check.
 *
 * BOUNDS below names, for each record, the exact text where the article starts
 * and where it ends. Both markers must
 * occur exactly once, start before end; otherwise nothing is written. Records
 * marked no_content hold no article at all; on the curator's ruling their
 * raw_text is emptied, and their card, summary, and relationships stay.
 *
 * One entity was read from the chrome alone: P2178 "Jules M. Boykoff", whose
 * only mention was a byline in The Nation's related-articles list around
 * RECORD-00673. It has no relationship, so once the list is gone it has no
 * evidence and is removed. A name-matching rule was tried and rejected: most
 * entity names are paraphrases that never appear verbatim, so it would have
 * removed entities whose evidence is the article itself.
 *
 * Rows the fix does not change keep their bytes; see data/lib/csv-record-surgery.js.
 * Re-runs are a no-op: a trimmed record no longer starts with the toolbar.
 *
 * Usage: node data/fixes/apply-2026-12-01-capture-chrome-trim.js [--dry-run]
 */
import { readFileSync, writeFileSync, renameSync } from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import { assertNoPendingCapture } from '../lib/pending-capture.js';
import { loadCsv, renderCsv, serializeRecord, verifyEdit } from '../lib/csv-record-surgery.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const RECORDS_PATH = path.join(HERE, '..', 'archive_records-public.csv');
const ENTITIES_PATH = path.join(HERE, '..', 'extracted_entities.csv');
const RELATIONSHIPS_PATH = path.join(HERE, '..', 'extracted_relationships.csv');
// Where each article starts and ends, copied verbatim from its raw_text.
export const BOUNDS = [
  {"id": "RECORD-00673", "start": "\"Blogging, Journalism, and Credibility: Battleground", "end": "we in my industry need to learn how to mobilize.\"", "no_content": false, "note": "Dropped Wayback toolbar, cookie/login boxes, 'Keep Reading' loader and the Latest/Editor's picks article lists."},
  {"id": "RECORD-00693", "start": "At Attytood, where I check in regularly, Will Bunch", "end": "maverick delivering straight talk, over and over and over.”", "no_content": false, "note": "Dropped Wayback/Archive Team header, HuffPost menus and share buttons, membership promo, author box, topic tags and extension-blocked notice."},
  {"id": "RECORD-00694", "start": "A few riddles, questions and observations about the story", "end": "if they are not attributable to people with names?\")", "no_content": false, "note": "Dropped Wayback header, HuffPost menus, share buttons, HuffPost Plus promo and author follow links."},
  {"id": "RECORD-00706", "start": "_Keynote speech to Bonn Institute [by Jay Rosen", "end": "Thank you for your attention.", "no_content": false, "note": "Dropped Wayback/Archive Team header, skip link, German newsletter signup and cookie banner; a German 'Über den Autoren' bio box mid-speech remains inside the span."},
  {"id": "RECORD-00707", "start": "I am not sure how long I’m going to be doing this.", "end": "It is so much easier to go with the flow.", "no_content": false, "note": "Dropped Wayback header, Rob Wijnberg series intro and illustration credit, membership renewal box, Dig deeper links, app promo and member conversation footer."},
  {"id": "RECORD-00708", "start": "Even this far into his term, it is still a bit of a shock", "end": "This has consequences for our journalism. How can it not?", "no_content": false, "note": "Dropped Wayback/Archive Team header, Rob Wijnberg series intro and illustration credit, Dig deeper links, app promo and member conversation footer."},
  {"id": "RECORD-00709", "start": "As voters, as journalists, as citizens, and as writers,", "end": "its adoption by the big national news providers.", "no_content": false, "note": "Dropped Wayback header, Rob Wijnberg series intro and illustration credit, Dig deeper links, app promo and newsletter signup."},
  {"id": "RECORD-00725", "start": "Jay Rosen has been one of the major thinkers in journalism", "end": "journalism and its role in a democracy.", "no_content": false, "note": "Dropped Wayback header, skip link, lead photo, share/like buttons, subscribe box and comment form; one Media Nation signup line mid-post remains inside the span."},
  {"id": "RECORD-00729", "start": "June 5, 2009<br>It's been a frenzied media week", "end": "Guest photos by Robin Holland<br>Published June 5, 2009.", "no_content": false, "note": "Content is the episode description plus Rosen and Gladstone bios inside one table cell; dropped Wayback header, PBS layout tables, related media/reading lists, blog/comment widgets and footer."},
  {"id": "RECORD-00733", "start": null, "end": null, "no_content": true, "note": "Only Wayback header, WNYC network nav, show branding, photo caption, host credit and mailing-list form; the segment transcript was not captured."},
  {"id": "RECORD-00734", "start": null, "end": null, "no_content": true, "note": "Only Wayback/Archive Team header, WNYC network nav, show branding, photo caption, host credit and mailing-list form; the segment transcript was not captured."},
  {"id": "RECORD-00736", "start": "# News outlets should be openly 'pro-democracy,'", "end": "when these kinds of changes are suggested,\" Rosen said.", "no_content": false, "note": "Dropped Wayback header and trailing proxy error; an embedded video widget and two related-story links mid-article remain inside the span."},
  {"id": "RECORD-00737", "start": "Norms are powerful, until they aren’t.", "end": "/a-current-list-of-my-top-problems-in-pressthink-may-2021/).", "no_content": false, "note": "Dropped Wayback header, section links, share buttons, photo caption, comments toggle and ad pixels; an 'Article continues after advertisement' line remains inside the span."},
  {"id": "RECORD-00743", "start": "[Tech Is Eating Media. Now What?](http://web.archive.org", "end": "the way they make and maintain trust.", "no_content": false, "note": "Dropped Wayback/Archive Team header, Medium recommend counts and author follow widgets at top and bottom."},
  {"id": "RECORD-00756", "start": "Nov. 5, 2013, 2:29 p.m.", "end": "— Caroline O'Donovan", "no_content": false, "note": "Dropped Wayback header, Nieman Lab nav, Facebook/Instapaper widgets, What to read next, a reader comment, tags, prev/next links and site footer."},
  {"id": "RECORD-00762", "start": "“Want to attract more readers? Try listening to them.”", "end": "and the new culture of participation.", "no_content": false, "note": "Dropped Wayback/Archive Team header, skip link and Back to Ideas link; capture ends at the article's last paragraph with no footer."},
  {"id": "RECORD-00782", "start": "_This is adapted and expanded from the [Inaugural Lecture]", "end": "development. _Bonne chance!_", "no_content": false, "note": "Dropped Wayback header, a full injected archive.org nav menu and 'not archived' notice, and the trailing Posterous tracker line."},
  {"id": "RECORD-00792", "start": "# Jay Rosen\n\n## Professor, New York University", "end": "with a focus on problems in the coverage of politics.", "no_content": false, "note": "Kept name, title, video note and bio; dropped Wayback header, UT nav, a misattributed 'Jason was the chair' note, YouTube embed and injected archive.org menus."},
  {"id": "RECORD-00803", "start": "[**Blowback!**](http://web.archive.org", "end": "/pubzone/weblogs/pressthink/) blog.", "no_content": false, "note": "Dropped Wayback header, the Blowback feature promo after the author tagline, copyright line, section links and feedback widgets."},
];
const TOOLBAR = 'The Wayback Machine -';

function only(text, marker, id, label) {
  const at = text.indexOf(marker);
  if (at < 0 || text.indexOf(marker, at + 1) >= 0) throw new Error(`${id}: ${label} marker must occur exactly once`);
  return at;
}

export const CHROME_ONLY_ENTITIES = ['P2178'];

/** Remove the entities whose only evidence was chrome in a trimmed record. */
function pruneChromeEntities(textById) {
  const cited = new Set();
  for (const { record } of loadCsv(readFileSync(RELATIONSHIPS_PATH, 'utf-8')).entries) {
    cited.add(record.source_entity_id);
    cited.add(record.target_entity_id);
  }
  const entities = loadCsv(readFileSync(ENTITIES_PATH, 'utf-8'));
  const removed = [];
  const kept = entities.entries.filter(({ record }) => {
    if (!CHROME_ONLY_ENTITIES.includes(record.entity_id)) return true;
    if (cited.has(record.entity_id)) throw new Error(`${record.entity_id} has a relationship; it is not chrome-only`);
    if (!textById.has(record.first_mention_record_id)) throw new Error(`${record.entity_id} is not first seen in a trimmed record`);
    removed.push(`${record.entity_id} ${record.entity_name}`);
    return false;
  });
  if (!removed.length) return null;
  const text = renderCsv(entities, kept.map((entry) => entry.raw));
  const problems = verifyEdit(text, kept.map((entry) => entry.record), entities.columns);
  if (problems.length) throw new Error(`entity edit did not verify:\n${problems.join('\n')}`);
  console.log(`Removed entities with only chrome evidence: ${removed.join(', ')}`);
  return text;
}

function main() {
  const file = loadCsv(readFileSync(RECORDS_PATH, 'utf-8'));
  const byId = new Map(file.entries.map((entry) => [entry.record.id, entry]));
  const changes = new Map();
  for (const bound of BOUNDS) {
    const { record } = byId.get(bound.id);
    if (bound.no_content) {
      if (record.raw_text.includes(TOOLBAR)) {
        changes.set(bound.id, {
          ...record,
          raw_text: '',
          notes: `${record.notes} | [2026-12-01] raw_text emptied: the capture held only page chrome, no segment text (#864).`,
        });
        console.log(`${bound.id}: ${record.raw_text.length} -> 0 chars (no article)`);
      }
      continue;
    }
    if (!record.raw_text.includes(TOOLBAR)) continue;
    const start = only(record.raw_text, bound.start, bound.id, 'start');
    const end = only(record.raw_text, bound.end, bound.id, 'end') + bound.end.length;
    if (end <= start) throw new Error(`${bound.id}: end comes before start`);
    const text = record.raw_text.slice(start, end).trim();
    changes.set(bound.id, {
      ...record,
      raw_text: text,
      notes: `${record.notes} | [2026-12-01] raw_text trimmed to the article; Wayback toolbar and site chrome removed (#864).`,
    });
    console.log(`${bound.id}: ${record.raw_text.length} -> ${text.length} chars`);
  }
  const trimmedText = new Map(BOUNDS.filter((bound) => !bound.no_content).map((bound) => [
    bound.id, (changes.get(bound.id) || byId.get(bound.id).record).raw_text]));
  const entityText = pruneChromeEntities(trimmedText);
  if (!changes.size) {
    if (entityText && !process.argv.includes('--dry-run')) {
      assertNoPendingCapture(RECORDS_PATH);
      writeFileSync(`${ENTITIES_PATH}.tmp`, entityText, 'utf-8');
      renameSync(`${ENTITIES_PATH}.tmp`, ENTITIES_PATH);
    }
    if (!entityText) console.log('Nothing to change: every record is already trimmed.');
    return;
  }
  const raws = file.entries.map((entry) => (
    changes.has(entry.record.id) ? serializeRecord(changes.get(entry.record.id), file.columns) : entry.raw));
  const expected = file.entries.map((entry) => changes.get(entry.record.id) || entry.record);
  const text = renderCsv(file, raws);
  const problems = verifyEdit(text, expected, file.columns);
  if (problems.length) throw new Error(`edit did not verify, nothing written:\n${problems.join('\n')}`);
  if (process.argv.includes('--dry-run')) return;
  assertNoPendingCapture(RECORDS_PATH);
  writeFileSync(`${RECORDS_PATH}.tmp`, text, 'utf-8');
  renameSync(`${RECORDS_PATH}.tmp`, RECORDS_PATH);
  if (entityText) {
    writeFileSync(`${ENTITIES_PATH}.tmp`, entityText, 'utf-8');
    renameSync(`${ENTITIES_PATH}.tmp`, ENTITIES_PATH);
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
