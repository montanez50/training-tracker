import { Dexie, type Table } from 'dexie';
import type {
  AppState, Draft, Exercise, ExerciseLog, Photo, RoutineEntry, Weekday, Workout
} from '../domain/types.ts';

export function createDatabase(name = 'training-tracker') {
  const db = new Dexie(name) as Dexie & {
    routineEntries: Table<RoutineEntry, [Weekday, string]>;
    exercises: Table<Exercise, string>;
    photos: Table<Photo, string>;
    workouts: Table<Workout, string>;
    exerciseLogs: Table<ExerciseLog, [string, string]>;
    drafts: Table<Draft, [string, Weekday, string]>;
    appState: Table<AppState, 'main'>;
  };

  db.version(1).stores({
    routineEntries: '[weekday+exerciseId], [weekday+sortOrder], exerciseId',
    exercises: 'id, photoId',
    photos: 'id',
    workouts: 'id, &[localDate+routineWeekday]',
    exerciseLogs: '[workoutId+exerciseId], [exerciseId+completedAt]',
    drafts: '[localDate+routineWeekday+exerciseId]',
    appState: 'key'
  });

  return db;
}

export type TrackerDatabase = ReturnType<typeof createDatabase>;
