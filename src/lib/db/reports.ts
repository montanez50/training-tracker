import type { ReportSession } from '../domain/reports.ts';
import type { TrackerDatabase } from './schema.ts';

export function readReports(db: TrackerDatabase) {
  return db.transaction('r', db.workouts, db.exerciseLogs, db.exercises, async () => {
    const [workouts, logs, exercises] = await Promise.all([
      db.workouts.toArray(), db.exerciseLogs.toArray(), db.exercises.toArray()
    ]);
    const dates = new Map(workouts.map(({ id, localDate }) => [id, localDate]));
    const sessions: ReportSession[] = logs.flatMap((log) => {
      const date = dates.get(log.workoutId);
      return date && log.sets.length ? [{ date, log }] : [];
    });
    return { sessions, exercises };
  });
}
