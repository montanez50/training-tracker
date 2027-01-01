import 'fake-indexeddb/auto';
import assert from 'node:assert/strict';
import { serialize } from 'node:v8';
import { test, type TestContext } from 'node:test';
import { createDatabase } from '../../src/lib/db/schema.ts';
import { createRoutineRepository } from '../../src/lib/db/routines.ts';
import { createLoggerRepository } from '../../src/lib/db/logger.ts';
import { getWorkoutForDate } from '../../src/lib/db/workouts.ts';
import { localDay } from '../../src/lib/domain/workout-date.ts';

const targets = { targetSets: 3, targetReps: 10 };
const machine = { nickname: 'Prensa', setupNotes: 'Asiento 4', unit: 'kg' as const, stepMilli: 2500 };

function setup(t: TestContext) {
  const db = createDatabase(`tracker-test-${crypto.randomUUID()}`);
  t.after(() => db.delete());
  return { db, routines: createRoutineRepository(db) };
}

test('local date and selected routine weekday are independent across midnight', async (t) => {
  const { db } = setup(t);
  const before = new Date(2027, 0, 4, 23, 59);
  const after = new Date(2027, 0, 5, 0, 0);
  assert.deepEqual(localDay(before), { date: '2027-01-04', weekday: 1 });
  assert.deepEqual(localDay(after), { date: '2027-01-05', weekday: 2 });
  const workout = await getWorkoutForDate(db, localDay(after).date, 1, +after);
  assert.equal(workout.localDate, '2027-01-05');
  assert.equal(workout.routineWeekday, 1);
  const same = await getWorkoutForDate(db, '2027-01-05', 1, +after + 10);
  assert.equal(workout.id, same.id);
  assert.equal(await db.workouts.count(), 1);
});

test('reusing an exercise on another day shares identity and preserves per-day targets', async (t) => {
  const { db, routines } = setup(t);
  const id = await routines.create(1, machine, targets);
  const tuesdayTargets = { targetSets: 2, targetReps: 8 };
  await routines.assign(2, id, tuesdayTargets);
  assert.equal(await routines.assign(2, id, tuesdayTargets), false);
  assert.equal(await db.exercises.count(), 1);
  const monday = await routines.readDay(1, '2027-01-05');
  const tuesday = await routines.readDay(2, '2027-01-05');
  assert.deepEqual(monday.map((row) => [row.exercise.id, row.entry.targetReps]), [[id, 10]]);
  assert.deepEqual(tuesday.map((row) => [row.exercise.id, row.entry.targetReps]), [[id, 8]]);
  assert.equal(await db.workouts.count(), 0);
});

test('only persisted drafts for the selected date and routine identify cards to resume', async (t) => {
  const { db, routines } = setup(t);
  const logger = createLoggerRepository(db);
  const exerciseId = await routines.create(1, machine, targets);
  const otherId = await routines.create(1, { ...machine, nickname: 'Banco' }, targets);
  await routines.assign(2, exerciseId, { targetSets: 2, targetReps: 8 });
  const key = { localDate: '2027-01-05', routineWeekday: 1 as const, exerciseId };
  const dayIds = () => logger.draftExerciseIds(key.localDate, key.routineWeekday);
  const session = await logger.read(key);
  assert.deepEqual(await dayIds(), []);
  for (const other of [
    { ...key, routineWeekday: 2 as const },
    { ...key, localDate: '2027-01-04', exerciseId: otherId },
    { ...key, localDate: '2027-01-06', exerciseId: otherId }
  ]) {
    const { draft } = await logger.read(other);
    await logger.persistDraft(draft, null);
  }
  assert.deepEqual(await dayIds(), []);
  const revision = await logger.persistDraft(session.draft, session.draftRevision);
  assert.deepEqual(await dayIds(), [exerciseId]);
  const older = await logger.olderDrafts(key.localDate);
  assert.deepEqual(older.map(({ key }) => key), [{ ...key, localDate: '2027-01-04', exerciseId: otherId }]);
  assert.equal((await logger.read(key)).draftRevision, revision);
  assert.equal((await routines.readDay(1, key.localDate))[0].completed, false);
  await logger.discardDraft(key, revision);
  assert.deepEqual(await dayIds(), []);
});

test('editing or removing a routine entry preserves the exercise and its history', async (t) => {
  const { db, routines } = setup(t);
  const id = await routines.create(1, machine, targets);
  await routines.assign(2, id, targets);
  const workout = await getWorkoutForDate(db, '2027-01-04', 1, 100);
  const log = {
    workoutId: workout.id, exerciseId: id, completedAt: 101, updatedAt: 101,
    plannedSets: 3, sets: [{ weightMilli: 45000, reps: 10, unit: 'kg' as const }], comparisonBaseline: null
  };
  await db.exerciseLogs.add(log);
  assert.equal((await routines.readDay(1, '2027-01-04'))[0]?.completed, true);
  assert.equal((await routines.readDay(1, '2027-01-05'))[0]?.completed, false);
  await routines.update(1, id, { ...machine, nickname: 'Prensa inclinada' }, { ...targets, targetSets: 4 });
  assert.equal((await routines.readDay(1, '2027-01-05'))[0]?.entry.targetSets, 4);
  await routines.remove(1, id);
  assert.deepEqual(await routines.readDay(1, '2027-01-05'), []);
  const [row] = await routines.readDay(2, '2027-01-05');
  assert.equal(row.exercise.nickname, 'Prensa inclinada');
  assert.equal(row.entry.targetSets, 3);
  assert.deepEqual(row.reference, { localDate: workout.localDate, set: log.sets[0] });
  assert.deepEqual(await db.exerciseLogs.get([workout.id, id]), log);
});

test('invalid assignments leave no partially created exercise or routine entry', async (t) => {
  const { db, routines } = setup(t);
  await assert.rejects(routines.create(1, machine, { ...targets, targetSets: 0 }));
  await assert.rejects(routines.assign(1, 'missing', targets));
  assert.equal(await db.exercises.count(), 0);
  assert.equal(await db.routineEntries.count(), 0);
});

test('concurrent reuse rejects conflicting targets without changing the winning assignment', async (t) => {
  const { db, routines } = setup(t);
  const id = await routines.create(1, machine, targets);
  const otherDb = createDatabase(db.name);
  const otherTargets = { targetSets: 2, targetReps: 13 };
  const results = await Promise.allSettled([
    routines.assign(7, id, targets),
    createRoutineRepository(otherDb).assign(7, id, otherTargets)
  ]).finally(() => otherDb.close());
  const winner = results.findIndex(({ status }) => status === 'fulfilled');
  assert.equal(results[winner]?.status, 'fulfilled');
  const conflict = results[1 - winner];
  assert.equal(conflict.status, 'rejected');
  assert.equal(conflict.reason.name, 'RoutineAssignmentConflict');
  const entry = await db.routineEntries.get([7, id]);
  assert.deepEqual({ targetSets: entry?.targetSets, targetReps: entry?.targetReps }, winner === 0 ? targets : otherTargets);
  assert.equal(await db.routineEntries.count(), 2);
  assert.equal(await db.exercises.count(), 1);
});

test('rejected edits preserve associations and history through a reopen', async (t) => {
  const { db, routines } = setup(t);
  const day = '2027-01-05';
  const id = await routines.create(1, machine, targets);
  const workout = await getWorkoutForDate(db, day, 1);
  await db.exerciseLogs.add({
    workoutId: workout.id, exerciseId: id, completedAt: 1, updatedAt: 1, plannedSets: 3,
    sets: [{ weightMilli: 45000, reps: 10, unit: 'kg' }], comparisonBaseline: null
  });
  const snapshot = async () => serialize(await Promise.all(db.tables.map((table) => table.toArray())));
  const original = await snapshot();
  for (const operation of [
    () => routines.update(1, id, { ...machine, nickname: 'Cambio' }, { ...targets, targetReps: 0 }),
    () => routines.update(1, id, { ...machine, stepMilli: 0 }, targets),
    () => routines.update(2, id, { ...machine, nickname: 'Cambio' }, targets),
    () => routines.readDay(1, '2027-02-29')
  ]) {
    await assert.rejects(operation);
    assert.deepEqual(await snapshot(), original);
  }
  db.close();
  await db.open();
  assert.deepEqual(await snapshot(), original);
  assert.equal((await routines.readDay(1, day))[0].completed, true);
  assert.equal((await routines.readDay(1, '2027-01-06'))[0].completed, false);
});
