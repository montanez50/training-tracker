import 'fake-indexeddb/auto';
import assert from 'node:assert/strict';
import { serialize } from 'node:v8';
import test, { type TestContext } from 'node:test';
import { createDatabase } from '../../src/lib/db/schema.ts';
import { createRoutineRepository } from '../../src/lib/db/routines.ts';
import { createLoggerRepository } from '../../src/lib/db/logger.ts';
import { applyToAll, collectSets, parseWeight, stepWeight } from '../../src/lib/domain/sets.ts';
import { compareTopSets, topSet } from '../../src/lib/domain/progress.ts';
import type { Draft } from '../../src/lib/domain/types.ts';

const exercise = { nickname: 'Remo', setupNotes: 'Asiento 4', unit: 'kg' as const, stepMilli: 2500 };
const targets = { targetSets: 3, targetReps: 10 };
const rows = (...weights: string[]): Draft['rows'] => weights.map((weightText) => ({ weightText, repsText: '10' }));

async function setup(t: TestContext) {
  const db = createDatabase(`logger-${crypto.randomUUID()}`);
  t.after(() => db.delete());
  const routines = createRoutineRepository(db);
  const exerciseId = await routines.create(1, exercise, targets);
  await routines.assign(2, exerciseId, targets);
  return {
    db, routines, logger: createLoggerRepository(db),
    key: (localDate = '2027-01-05', routineWeekday: 1 | 2 = 1) => ({ localDate, routineWeekday, exerciseId })
  };
}

test('decimals and steppers are exact; bulk entry saves identical individual sets and zero is explicit', () => {
  assert.equal(parseWeight('12,125'), 12125);
  assert.equal(parseWeight('0'), 0);
  for (const input of ['', '-1', '1e3', '0,0001', '9999999999999999']) assert.equal(parseWeight(input), null);
  assert.equal(stepWeight('12,125', 2500), '14.625');
  assert.equal(stepWeight('1', -2500), '0');
  assert.equal(stepWeight('', -2500), null);
  const empty = { weightText: '', repsText: '' };
  assert.deepEqual(collectSets([empty, ...rows('0')], 'kg'), {
    sets: [{ weightMilli: 0, reps: 10, unit: 'kg' }], invalidRows: []
  });
  assert.deepEqual(collectSets([{ weightText: '', repsText: '10' }], 'kg').invalidRows, [0]);
  assert.deepEqual(applyToAll([...rows('0'), empty, empty], 0), rows('0', '0', '0'));
  assert.equal(applyToAll([empty], 0), null);
});

test('copy fills only trimmed blank rows; explicit replacement changes only different rows', () => {
  const source = { weightText: '0', repsText: '10' };
  const complete = { weightText: '40', repsText: '8' };
  const weightOnly = { weightText: ' 35 ', repsText: ' ' };
  const repsOnly = { weightText: ' ', repsText: '9' };
  const blank = { weightText: ' \t', repsText: ' ' };
  const input = [complete, source, weightOnly, repsOnly, blank, { ...source }];
  assert.deepEqual(applyToAll(input, 1), [complete, source, weightOnly, repsOnly, source, source]);
  assert.deepEqual(applyToAll(input, 1, 'replace'), input.map(() => source));
  assert.equal(applyToAll(input, 2), null);
  assert.equal(applyToAll(input, 3, 'replace'), null);
  assert.deepEqual(input, [complete, source, weightOnly, repsOnly, blank, source]);
});

test('top sets rank by weight before reps, compare lexicographically, and reject mismatched units', () => {
  const set = (weightMilli: number, reps: number, unit: 'kg' | 'lb' = 'kg') => ({ weightMilli, reps, unit });
  const previous = set(45000, 10);
  assert.deepEqual(topSet([set(45000, 9), set(42500, 20), previous]), previous);
  assert.equal(compareTopSets(set(47500, 8), previous), 'up');
  assert.equal(compareTopSets(set(45000, 12), previous), 'up');
  assert.equal(compareTopSets(set(45000, 10), previous), 'same');
  assert.equal(compareTopSets(set(45000, 9), previous), 'down');
  assert.equal(compareTopSets(set(42500, 20), previous), 'down');
  assert.equal(compareTopSets(set(100000, 10, 'lb'), previous), 'incomparable');
  assert.equal(compareTopSets(previous, null), 'first');
});

test('drafts reopen before defaults; invalid or incomplete submissions do not create a workout', async (t) => {
  const { db, logger, key } = await setup(t);
  const first = await logger.read(key());
  assert.equal(first.targetReps, 10);
  assert.deepEqual(first.draft.rows, Array.from({ length: 3 }, () => ({ weightText: '', repsText: '' })));
  await assert.rejects(logger.commit(first.draft, null, null), /No complete sets/);
  const draft = { ...first.draft, rows: [...rows('0'), { weightText: '4,', repsText: '' }] };
  const revision = await logger.persistDraft(draft, null);
  assert.deepEqual((await logger.read(key())).draft.rows, draft.rows);
  await assert.rejects(logger.commit(draft, revision, null), /Invalid set/);
  assert.equal(await db.workouts.count(), 0);
  assert.equal(await db.exerciseLogs.count(), 0);
  await logger.discardDraft(key(), revision);
  assert.equal((await logger.read(key())).draftRevision, null);
});

test('short saves require confirmation, stay on the pinned date and atomically complete one log', async (t) => {
  const { db, logger, routines, key } = await setup(t);
  const { draft } = await logger.read(key());
  const recorded = { ...draft, rows: rows('0', '45.5') };
  const revision = await logger.persistDraft(recorded, null);
  await assert.rejects(logger.commit(recorded, revision, null), /Partial session requires confirmation/);
  assert.equal(await db.drafts.count(), 1);
  const log = await logger.commit(recorded, revision, null, true);
  assert.deepEqual(log.sets.map(({ weightMilli }) => weightMilli), [0, 45500]);
  assert.equal(await db.drafts.count(), 0);
  assert.equal((await db.workouts.get(log.workoutId))?.localDate, '2027-01-05');
  assert.equal((await routines.readDay(1, '2027-01-05'))[0].completed, true);
  assert.equal((await routines.readDay(1, '2027-01-06'))[0].completed, false);
  await assert.rejects(logger.commit(recorded, revision, null, true), /changed/);
  assert.equal(await db.exerciseLogs.count(), 1);
});

test('a failed draft deletion rolls back both the log and workout and leaves the draft recoverable', async (t) => {
  const { db, logger, key } = await setup(t);
  const { draft } = await logger.read(key());
  const recorded = { ...draft, rows: rows('45', '45', '40') };
  const revision = await logger.persistDraft(recorded, null);
  const fail = () => { throw new Error('Draft delete failed'); };
  db.drafts.hook('deleting', fail);
  await assert.rejects(logger.commit(recorded, revision, null), /Draft delete failed/);
  db.drafts.hook('deleting').unsubscribe(fail);
  assert.equal(await db.workouts.count(), 0);
  assert.equal(await db.exerciseLogs.count(), 0);
  assert.deepEqual((await logger.read(key())).draft.rows, recorded.rows);
  const initial = await logger.commit(recorded, revision, null);
  const saved = await logger.read(key());
  const correction = { ...saved.draft, rows: rows('50', '48', '47') };
  const correctionRevision = await logger.persistDraft(correction, saved.draftRevision);
  db.drafts.hook('deleting', fail);
  await assert.rejects(logger.commit(correction, correctionRevision, null), /Draft delete failed/);
  db.drafts.hook('deleting').unsubscribe(fail);
  assert.deepEqual(await db.exerciseLogs.toArray(), [initial]);
  assert.deepEqual((await logger.read(key())).draft.rows, correction.rows);
});

test('an older draft is discoverable and keeps its date and planned count after routine changes', async (t) => {
  const { db, logger, routines, key } = await setup(t);
  const { draft } = await logger.read(key());
  const edited = { ...draft, rows: rows('10', '12', '14') };
  const revision = await logger.persistDraft(edited, null);
  assert.deepEqual(await logger.olderDrafts('2027-01-05'), []);
  assert.deepEqual((await logger.olderDrafts('2027-01-06')).map((item) => item.key), [key()]);
  await routines.update(1, draft.exerciseId, exercise, { ...targets, targetSets: 5 });
  const recovered = await logger.read(key());
  assert.equal(recovered.draft.plannedSets, 3);
  assert.equal((await logger.read(key('2027-01-06'))).draft.plannedSets, 5);
  const saved = await logger.commit(recovered.draft, revision, recovered.baseline);
  assert.equal(saved.plannedSets, 3);
  assert.equal((await db.workouts.get(saved.workoutId))?.localDate, '2027-01-05');
});

test('latest prior session crosses routine days; corrections freeze the original top set and keep five sessions', async (t) => {
  const { db, logger, routines, key } = await setup(t);
  for (let date = 1; date <= 7; date++) {
    const day = key(`2027-01-0${date}`, date % 2 === 0 ? 1 : 2);
    const view = await logger.read(day);
    if (date === 7) {
      assert.equal(view.recent.length, 5);
      assert.equal(view.recent[0].localDate, '2027-01-06');
      assert.equal(view.baseline?.topSet.weightMilli, 46000);
      assert.equal(view.baselineDate, '2027-01-06');
      assert.deepEqual(view.draft.rows, rows('46', '46', '46'));
    }
    await logger.commit({ ...view.draft, rows: rows(`${40 + date}`, `${40 + date}`, `${40 + date}`) }, null, view.baseline);
  }
  const focalKey = key('2027-01-07', 2);
  const original = await logger.read(focalKey);
  assert.equal(original.baselineDate, '2027-01-06');
  const earlierKey = key('2027-01-06');
  const earlier = await logger.read(earlierKey);
  assert.deepEqual(earlier.draft.rows, rows('46', '46', '46'));
  await logger.commit({ ...earlier.draft, rows: rows('60', '60', '60') }, null, earlier.baseline);
  const updated = await logger.commit({ ...original.draft, rows: rows('48', '47', '45') }, null, original.baseline);
  assert.equal(updated.comparisonBaseline?.topSet.weightMilli, 46000);
  assert.equal(updated.completedAt, original.log?.completedAt);
  assert.equal(await db.exerciseLogs.count(), 7);
  const otherUnit = { ...exercise, unit: 'lb' as const };
  await routines.update(1, focalKey.exerciseId, otherUnit, targets);
  const next = await logger.read(key('2027-01-08'));
  assert.equal(next.draft.unit, 'lb');
  assert.equal(next.draft.rows[0].weightText, '');
  assert.equal(next.prefilledFrom, null);
  assert.equal(next.baseline?.topSet.unit, 'kg');
  const first = await logger.read(key('2027-01-01', 2));
  assert.equal(first.baseline, null);
});

test('a reused exercise shows the set recorded for each day after a correction', async (t) => {
  const { logger, routines, key } = await setup(t);
  const monday = key('2027-01-04');
  const tuesday = key('2027-01-05', 2);
  const first = await logger.read(monday);
  const original = await logger.commit({ ...first.draft, rows: rows('22', '21', '20') }, null, first.baseline);
  const [upcoming] = await routines.readDay(2, tuesday.localDate);
  assert.equal(upcoming.recordedSet, null);
  assert.deepEqual(upcoming.reference, { localDate: monday.localDate, set: original.sets[2] });

  const second = await logger.read(tuesday);
  await logger.commit({ ...second.draft, rows: rows('25', '25', '25') }, null, second.baseline);
  const correction = await logger.read(tuesday);
  const updated = await logger.commit({ ...correction.draft, rows: rows('30', '30', '30') }, null, correction.baseline);
  const [mondayRow] = await routines.readDay(1, monday.localDate);
  const [tuesdayRow] = await routines.readDay(2, tuesday.localDate);
  assert.equal(mondayRow.completed, true);
  assert.equal(tuesdayRow.completed, true);
  assert.deepEqual(mondayRow.recordedSet, original.sets[2]);
  assert.deepEqual(tuesdayRow.recordedSet, updated.sets[2]);
  assert.equal(mondayRow.reference, null);
  assert.deepEqual((await logger.read(monday)).log, original);
});

test('prefill identifies the session actually copied, not a correction or a reopened draft', async (t) => {
  const { logger, key } = await setup(t);
  const monday = key('2027-01-04');
  const tuesday = key('2027-01-05', 2);
  const first = await logger.read(monday);
  assert.equal(first.prefilledFrom, null);
  const saved = await logger.commit({ ...first.draft, rows: rows('22', '21', '20') }, null, first.baseline);
  const prefilled = await logger.read(tuesday);
  assert.deepEqual(prefilled.draft.rows, rows('22', '21', '20'));
  assert.deepEqual(prefilled.prefilledFrom, { localDate: monday.localDate, set: saved.sets[2] });
  await logger.persistDraft({ ...prefilled.draft, rows: rows('25', '25', '25') }, prefilled.draftRevision);
  const reopened = await logger.read(tuesday);
  assert.deepEqual(reopened.draft.rows, rows('25', '25', '25'));
  assert.equal(reopened.prefilledFrom, null);
  assert.equal((await logger.read(monday)).prefilledFrom, null);
});

test('another tab cannot overwrite a newer draft or a saved correction', async (t) => {
  const { db, logger, key } = await setup(t);
  const other = createDatabase(db.name);
  try {
    const second = createLoggerRepository(other);
    const initial = await logger.read(key());
    const revision = await logger.persistDraft({ ...initial.draft, rows: rows('12', '13', '14') }, null);
    await assert.rejects(second.persistDraft({ ...initial.draft, rows: rows('60') }, null), /changed/);
    assert.equal((await logger.read(key())).draft.rows[0].weightText, '12');
    const fresh = await second.read(key());
    await second.commit(fresh.draft, revision, fresh.baseline);
    const copy = await logger.read(key());
    const newer = await second.commit({ ...copy.draft, rows: rows('15', '16', '17') }, null, copy.baseline);
    await assert.rejects(logger.commit(copy.draft, null, copy.baseline), /changed/);
    assert.equal((await db.exerciseLogs.toArray())[0].updatedAt, newer.updatedAt);
  } finally {
    other.close();
  }
});

test('a deleted and recreated draft rejects stale writes, discard, and completion at the same wall time', async (t) => {
  const { db, logger, key } = await setup(t);
  const other = createDatabase(db.name);
  let now = 1804100000000;
  t.mock.method(Date, 'now', () => now);
  try {
    const second = createLoggerRepository(other);
    const { draft } = await logger.read(key());
    const revision = await logger.persistDraft({ ...draft, rows: rows('14') }, null);
    const stale = await second.read(key());
    now += 10_000;
    await logger.discardDraft(key(), revision);
    now -= 10_000;
    await logger.persistDraft({ ...draft, rows: rows('22') }, null);
    const snapshot = async () => serialize(await Promise.all(db.tables.map((table) => table.toArray())));
    const before = await snapshot();
    for (const operation of [
      () => second.persistDraft({ ...stale.draft, rows: rows('16') }, stale.draftRevision),
      () => second.discardDraft(key(), stale.draftRevision),
      () => second.commit(stale.draft, stale.draftRevision, stale.baseline, true)
    ]) {
      await assert.rejects(operation, { name: 'LoggerConflict' });
      assert.deepEqual(await snapshot(), before);
    }
    assert.equal((await logger.read(key())).draft.rows[0].weightText, '22');
  } finally {
    other.close();
  }
});

test('drafts written without a revision remain editable and gain one on write', async (t) => {
  const { db, logger, key } = await setup(t);
  const { draft } = await logger.read(key());
  await db.drafts.add({ ...draft, rows: rows('22'), updatedAt: 100 });
  const old = await logger.read(key());
  const revision = await logger.persistDraft({ ...old.draft, rows: rows('28') }, old.draftRevision);
  const current = await logger.read(key());
  assert.equal(current.draftRevision, revision);
  assert.notEqual(current.draftRevision, old.draftRevision);
  assert.equal(current.draft.rows[0].weightText, '28');
});

test('set logs share a workout across exercises and the logger retrieves the full stored photo', async (t) => {
  const { db, logger, routines, key } = await setup(t);
  const other = createDatabase(db.name);
  try {
    const second = createLoggerRepository(other);
    const photo = new Blob(['full image bytes'], { type: 'image/webp' });
    await db.photos.add({ id: 'full', mime: photo.type, blob: photo, width: 5, height: 7 });
    await db.exercises.update(key().exerciseId, { photoId: 'full', thumbnail: new Blob(['crop']) });
    const otherId = await routines.create(1, { ...exercise, nickname: 'Banco' }, targets);
    const [main, separate] = await Promise.all([logger.read(key()), second.read({ ...key(), exerciseId: otherId })]);
    assert.equal(await main.photo?.text(), 'full image bytes');
    assert.equal(main.exercise.setupNotes, 'Asiento 4');
    const [a, b] = await Promise.all([
      logger.commit({ ...main.draft, rows: rows('16', '17', '18') }, null, main.baseline),
      second.commit({ ...separate.draft, rows: rows('0', '0', '0') }, null, separate.baseline)
    ]);
    assert.equal(a.workoutId, b.workoutId);
    assert.equal(await db.workouts.count(), 1);
    assert.equal(await db.exerciseLogs.count(), 2);
  } finally {
    other.close();
  }
});
