/**
 * Titles are one line.
 *
 * Some social source rows carry line breaks in their title column, copied
 * from the opening of the post. A record card, a browser tab, and a feed item
 * all expect one line, so the exporter turns each line break, with the spaces
 * around it, into one space. Other spacing, such as the non-breaking spaces some
 * titles use on purpose, is left alone.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { processRecord } from '../data/export-archive-data.js';

describe('exported titles', () => {
  it('collapses line breaks in a source title', () => {
    const record = processRecord({
      id: 'BSKY-99999',
      title: 'Three of the most powerful words in journalism: \n\n"Help us investigate..."',
      url: 'https://bsky.app/profile/jayrosen.bsky.social/post/x',
      publication_date: '2026-01-01',
      raw_text: 'Three of the most powerful words in journalism:\n\n"Help us investigate."',
    }, 0, 'social', {});
    assert.equal(record.title, 'Three of the most powerful words in journalism: "Help us investigate..."');
  });

  it('keeps non-breaking spaces a source title uses on purpose', () => {
    const record = processRecord({
      id: 'RECORD-99999',
      title: 'Why Trump Is Winning and the\u00a0Press\u00a0Is\u00a0Losing',
      url: 'https://example.invalid/essay',
      publication_date: '2016-01-01',
    }, 0, 'article', {});
    assert.equal(record.title, 'Why Trump Is Winning and the\u00a0Press\u00a0Is\u00a0Losing');
  });

  it('leaves no published title with a line break', () => {
    const { records } = JSON.parse(fs.readFileSync(new URL('../data/archive-data.json', import.meta.url), 'utf8'));
    const broken = records.filter((record) => /[\r\n]/.test(record.title || '')).map((record) => record.id);
    assert.deepEqual(broken, []);
  });
});
