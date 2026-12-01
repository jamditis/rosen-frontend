/**
 * data/fixes/apply-relationship-batch.js plans a reviewed batch of
 * agent-proposed relationships. These checks are what make an agent-written
 * batch safe to apply: every snippet is in its record, every pairing is one the
 * registry allows, a known name reuses its entity, and new ids never reuse a
 * retired one.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { batchState, planBatch } from '../data/fixes/apply-relationship-batch.js';
import { correctionFor } from '../data/fixes/apply-2026-12-01-batch-mention-counts.js';

const registry = {
  'Affiliated With': { status: 'accepted', allowedSourceTypes: ['Person'], allowedTargetTypes: ['Organization'] },
  Mentions: { status: 'accepted', allowedSourceTypes: ['Person'], allowedTargetTypes: ['Person', 'Organization'] },
};
const base = () => ({
  records: new Map([['R1', 'Jane Doe teaches at Studio 20 with Jay Rosen.']]),
  entities: [
    { entity_id: 'P0005', entity_type: 'Person', entity_name: 'Jay Rosen' },
    { entity_id: 'O0179', entity_type: 'Organization', entity_name: 'Studio 20' },
  ],
  relationships: [{ relationship_id: 'R1_REL_002', source_record_id: 'R1' }],
  retired: ['P0009'],
  registry,
  date: '2026-12-01',
});

describe('relationship batch planning', () => {
  it('adds a new entity after the highest live or retired id and numbers rows after existing ones', () => {
    const { newEntities, newRows } = planBatch([
      { record: 'R1', source: { name: 'Jane Doe', type: 'Person' }, type: 'Affiliated With', target: 'O0179', snippet: 'Jane Doe teaches at Studio 20' },
    ], base());
    assert.equal(newEntities[0].entity_id, 'P0010');
    assert.equal(newRows[0].relationship_id, 'R1_REL_003');
  });

  it('reuses an existing entity whose name and type match', () => {
    const { newEntities, newRows } = planBatch([
      { record: 'R1', source: { name: 'jay rosen', type: 'Person' }, type: 'Affiliated With', target: 'O0179', snippet: 'Studio 20 with Jay Rosen' },
    ], base());
    assert.equal(newEntities.length, 0);
    assert.equal(newRows[0].source_entity_id, 'P0005');
  });

  it('refuses a snippet that is not in the record', () => {
    assert.throws(() => planBatch([
      { record: 'R1', source: 'P0005', type: 'Affiliated With', target: 'O0179', snippet: 'Jay Rosen runs Studio 20' },
    ], base()), /snippet is not in its text/);
  });

  it('refuses a pairing the registry forbids', () => {
    assert.throws(() => planBatch([
      { record: 'R1', source: 'O0179', type: 'Affiliated With', target: 'P0005', snippet: 'Studio 20 with Jay Rosen' },
    ], base()), /does not allow Organization -> Person/);
  });
});

describe('relationship batch state', () => {
  const row = { record: 'R1', source: 'P0005', type: 'Mentions', target: 'O0179', snippet: 'Jay Rosen' };
  const existing = [{
    source_record_id: 'R1', relationship_type: 'Mentions', context_snippet: 'Jay Rosen',
    source_entity_id: 'P0005', source_entity_name: 'Jay Rosen', target_entity_id: 'O0179', target_entity_name: 'Studio 20',
  }];

  it('reports a batch whose every row exists as applied', () => {
    assert.equal(batchState([row], existing), 'applied');
  });

  it('reports a batch with no rows written as new, even when its record has other relationships', () => {
    assert.equal(batchState([{ ...row, snippet: 'Studio 20' }], existing), 'new');
  });

  it('refuses a batch that is only partly applied', () => {
    assert.throws(() => batchState([row, { ...row, snippet: 'Studio 20' }], existing), /partly applied/);
  });

  it('tells apart rows that share a record, type, and snippet but link different entities', () => {
    assert.throws(() => batchState([row, { ...row, target: 'O0002' }], existing), /partly applied/);
  });

  it('matches a new-entity endpoint by name and type', () => {
    assert.equal(batchState([{ ...row, target: { name: 'studio 20', type: 'Organization' } }], existing), 'applied');
  });
});

describe('relationship batch mention counts', () => {
  it('adds one mention per record where an entity gains its first relationship', () => {
    const state = base();
    state.records.set('R2', 'Jane Doe and Jay Rosen at Studio 20.');
    state.relationships.push({ source_record_id: 'R1', source_entity_id: 'P0005', target_entity_id: 'O0179' });
    const jane = { name: 'Jane Doe', type: 'Person' };
    const { newEntities, mentionsAdded } = planBatch([
      { record: 'R1', source: jane, type: 'Affiliated With', target: 'O0179', snippet: 'Jane Doe teaches at Studio 20' },
      { record: 'R1', source: jane, type: 'Mentions', target: 'P0005', snippet: 'Jane Doe' },
      { record: 'R2', source: jane, type: 'Affiliated With', target: 'O0179', snippet: 'Jane Doe and Jay Rosen at Studio 20' },
      { record: 'R2', source: 'P0005', type: 'Affiliated With', target: 'O0179', snippet: 'Jay Rosen at Studio 20' },
    ], state);
    assert.equal(newEntities[0].total_mentions, '2');
    assert.equal(mentionsAdded.get('O0179'), 1, 'Studio 20 already had a relationship in R1');
    assert.equal(mentionsAdded.get('P0005'), 1, 'Jay Rosen already had a relationship in R1');
  });
});

describe('batch mention-count repair', () => {
  it('applies at the old count and treats the corrected count as done', () => {
    assert.equal(correctionFor('15', '15', '17'), 'apply');
    assert.equal(correctionFor('17', '15', '17'), 'done');
  });

  it('stays a no-op after later batches raise the corrected count', () => {
    assert.equal(correctionFor('22', '15', '17'), 'done');
  });

  it('refuses a count between the old and corrected values', () => {
    assert.throws(() => correctionFor('16', '15', '17'), /expected 15, or 17 or more/);
  });
});
