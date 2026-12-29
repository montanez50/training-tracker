import type { Weekday } from '../domain/types.ts';
import { isWeekday, isWorkoutDate } from '../domain/workout-date.ts';
import type { TrackerDatabase } from './schema.ts';

export function findWorkout(db: TrackerDatabase, localDate: string, routineWeekday: Weekday) {
  return db.workouts.get({ '[localDate+routineWeekday]': [localDate, routineWeekday] });
}

/** Call only when recording a workout, never when selecting a routine. */
export function getWorkoutForDate(db: TrackerDatabase, localDate: string, routineWeekday: Weekday, now = Date.now()) {
  if (!isWorkoutDate(localDate) || !isWeekday(routineWeekday)) {
    throw new RangeError('Invalid workout date or routine weekday');
  }
  return db.transaction('rw', db.workouts, async () => {
    const existing = await findWorkout(db, localDate, routineWeekday);
    if (existing) return existing;
    const workout = { id: crypto.randomUUID(), localDate, routineWeekday, startedAt: now, updatedAt: now };
    await db.workouts.add(workout);
    return workout;
  });
}
