import 'fake-indexeddb/auto';
import assert from 'node:assert/strict';
import test from 'node:test';
import { createDatabase } from '../../src/lib/db/schema.ts';
import { readReports } from '../../src/lib/db/reports.ts';
import { attendance, bestSeries, calendarDays, streak } from '../../src/lib/domain/reports.ts';
import type { ExerciseLog, RecordedSet, Workout } from '../../src/lib/domain/types.ts';

const workout = (id: string, localDate: string): Workout => ({ id, localDate, routineWeekday: 5, startedAt: 1, updatedAt: 1 });
const set = (weightMilli: number, reps: number, unit: RecordedSet['unit'] = 'kg'): RecordedSet => ({ weightMilli, reps, unit });
const log = (workoutId: string, sets: RecordedSet[]): ExerciseLog => ({
  workoutId, exerciseId: 'pulldown', completedAt: 1, updatedAt: 1, plannedSets: 3, sets, comparisonBaseline: null
});

test('saved partial logs count by the real date, once per day, without touching drafts', async t => {
  const db = createDatabase(`reports-${crypto.randomUUID()}`);
  t.after(() => db.delete());
  await db.workouts.bulkAdd([workout('a', '2027-01-02'), { ...workout('b', '2027-01-02'), routineWeekday: 4 }, workout('c', '2027-01-04')]);
  await db.exerciseLogs.bulkAdd([log('a', [set(40000, 8)]), log('b', [set(40000, 10)]), log('c', [])]);
  await db.drafts.add({ localDate: '2027-01-05', routineWeekday: 5, exerciseId: 'pulldown', plannedSets: 3, unit: 'kg',
    rows: [{ weightText: '50', repsText: '12' }], baseLogUpdatedAt: null, updatedAt: 1 });
  const { sessions } = await readReports(db);
  assert.deepEqual([...attendance(sessions).keys()], ['2027-01-02']);
  assert.equal(attendance(sessions).get('2027-01-02')?.reduce((sum, row) => sum + row.log.sets.length, 0), 2);
  assert.equal((await db.drafts.toArray())[0].rows[0].weightText, '50');
  await db.exerciseLogs.put(log('a', [set(42500, 9)]));
  assert.equal(bestSeries((await readReports(db)).sessions, 'pulldown', 'kg', '2027-01-05', 4)[0].set.weightMilli, 42500);
});

test('Monday weeks cross years without letting an unfinished week reset the streak', () => {
  const days = ['2026-12-28', '2026-12-30', '2027-01-02', '2027-01-04', '2027-01-06', '2027-01-09', '2027-01-11', '2027-01-11'];
  assert.deepEqual(streak(days, '2027-01-13', 3), { thisWeek: 1, current: 2, best: 2 });
  assert.deepEqual(streak(days, '2027-01-13', 4), { thisWeek: 1, current: 0, best: 0 });
  assert.deepEqual(streak(days, '2027-01-18', 3), { thisWeek: 0, current: 0, best: 2 });
  assert.deepEqual(streak([...days, '2027-01-12', '2027-01-13'], '2027-01-13', 3), { thisWeek: 3, current: 3, best: 3 });
});

test('the calendar leads with Monday and includes leap days', () => {
  const days = calendarDays('2028-02');
  assert.equal(days[0], null);
  assert.equal(days[1], '2028-02-01');
  assert.equal(days.at(-1), '2028-02-29');
});

test('progress chooses best weight then reps per saved session, with bounded periods and separate units', () => {
  const sessions = [
    { date: '2026-11-21', log: log('old', [set(35000, 10)]) },
    { date: '2027-01-02', log: log('now', [set(40000, 8), set(39000, 12), set(40000, 10), set(90000, 9, 'lb')]) },
    { date: '2027-01-02', log: log('second', [set(40500, 7)]) },
    { date: '2027-02-01', log: log('future', [set(50000, 7)]) }
  ];
  assert.deepEqual(bestSeries(sessions, 'pulldown', 'kg', '2027-01-13', 4).map(p => p.set),
    [set(40000, 10), set(40500, 7)]);
  assert.equal(bestSeries(sessions, 'pulldown', 'kg', '2027-01-13', 12).length, 3);
  assert.deepEqual(bestSeries(sessions, 'pulldown', 'lb', '2027-01-13', 4).map(p => p.set), [set(90000, 9, 'lb')]);
});
