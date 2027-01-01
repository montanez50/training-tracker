import { Dexie } from 'dexie';
import type { DatedSet, Exercise, ExerciseDetails, RecordedSet, RoutineEntry, Targets, Weekday } from '../domain/types.ts';
import { isWeekday, isWorkoutDate } from '../domain/workout-date.ts';
import type { PhotoChange, PreparedPhoto } from '../domain/photos.ts';
import type { TrackerDatabase } from './schema.ts';
import { attachPhoto, removeOrphanedPhoto, requireSamePhoto } from './photos.ts';
import { requireGeneration } from './generation.ts';
import { findWorkout } from './workouts.ts';

export type RoutineRow = {
  entry: RoutineEntry; exercise: Exercise; completed: boolean;
  recordedSet: RecordedSet | null; reference: DatedSet | null;
};

export class RoutineAssignmentConflict extends Error {
  override name = 'RoutineAssignmentConflict';

  constructor() {
    super('Exercise already has different targets on this day');
  }
}

function verifyAssignment(weekday: Weekday, targets: Targets) {
  const positive = (value: number) => Number.isSafeInteger(value) && value > 0;
  if (!isWeekday(weekday) || !positive(targets.targetSets) || !positive(targets.targetReps)) {
    throw new RangeError('Invalid routine assignment');
  }
}

function normalizeExercise(details: ExerciseDetails): ExerciseDetails {
  if (!Number.isSafeInteger(details.stepMilli) || details.stepMilli <= 0 ||
      (details.unit !== 'kg' && details.unit !== 'lb')) {
    throw new RangeError('Invalid weight unit or step');
  }
  return {
    nickname: details.nickname?.trim() || null,
    setupNotes: details.setupNotes.trim(),
    unit: details.unit,
    stepMilli: details.stepMilli
  };
}

export function createRoutineRepository(db: TrackerDatabase, generation?: string) {
  function ordered(weekday: Weekday) {
    return db.routineEntries.where('[weekday+sortOrder]').between(
      [weekday, Dexie.minKey], [weekday, Dexie.maxKey], true, true
    );
  }

  async function append(weekday: Weekday, exerciseId: string, targets: Targets) {
    const last = await ordered(weekday).last();
    await db.routineEntries.add({
      weekday, exerciseId, targetSets: targets.targetSets, targetReps: targets.targetReps,
      sortOrder: last ? last.sortOrder + 1 : 0
    });
  }

  return {
    async create(weekday: Weekday, details: ExerciseDetails, targets: Targets, photo?: PreparedPhoto) {
      verifyAssignment(weekday, targets);
      const clean = normalizeExercise(details);
      const id = crypto.randomUUID();
      const now = Date.now();
      const tables = photo ? [db.exercises, db.routineEntries, db.photos] : [db.exercises, db.routineEntries];
      await db.transaction('rw', [...tables, db.appState], async () => {
        await requireGeneration(db, generation);
        const fields = photo ? await attachPhoto(db, photo) : { photoId: null, crop: null, thumbnail: null };
        await db.exercises.add({ ...clean, ...fields, id, createdAt: now, updatedAt: now });
        await append(weekday, id, targets);
      });
      return id;
    },

    async assign(weekday: Weekday, exerciseId: string, targets: Targets) {
      verifyAssignment(weekday, targets);
      return db.transaction('rw', db.exercises, db.routineEntries, db.appState, async () => {
        await requireGeneration(db, generation);
        if (!await db.exercises.get(exerciseId)) throw new Error('Exercise not found');
        const existing = await db.routineEntries.get([weekday, exerciseId]);
        if (existing) {
          if (existing.targetSets !== targets.targetSets || existing.targetReps !== targets.targetReps) {
            throw new RoutineAssignmentConflict();
          }
          return false;
        }
        await append(weekday, exerciseId, targets);
        return true;
      });
    },

    async update(weekday: Weekday, exerciseId: string, details: ExerciseDetails, targets: Targets, photo?: PhotoChange) {
      verifyAssignment(weekday, targets);
      const clean = normalizeExercise(details);
      const tables = photo ? [db.exercises, db.routineEntries, db.photos] : [db.exercises, db.routineEntries];
      await db.transaction('rw', [...tables, db.appState], async () => {
        await requireGeneration(db, generation);
        let prior: Exercise | undefined;
        if (photo) {
          prior = await db.exercises.get(exerciseId);
          if (!prior) throw new Error('Exercise not found');
          requireSamePhoto(prior, photo);
        }
        if (!await db.routineEntries.update([weekday, exerciseId], { targetSets: targets.targetSets, targetReps: targets.targetReps })) {
          throw new Error('Routine entry not found');
        }
        const fields = photo ? await attachPhoto(db, photo.image) : {};
        if (!await db.exercises.update(exerciseId, { ...clean, ...fields, updatedAt: Date.now() })) {
          throw new Error('Exercise not found');
        }
        if (photo && prior) await removeOrphanedPhoto(db, prior.photoId, photo.image.photo.id);
      });
    },

    remove(weekday: Weekday, exerciseId: string) {
      return db.transaction('rw', db.routineEntries, db.appState, async () => {
        await requireGeneration(db, generation);
        await db.routineEntries.delete([weekday, exerciseId]);
      });
    },

    listExercises() {
      return db.exercises.toArray();
    },

    async readDay(weekday: Weekday, localDate: string): Promise<RoutineRow[]> {
      if (!isWeekday(weekday) || !isWorkoutDate(localDate)) throw new RangeError('Invalid day');
      return db.transaction('r', db.routineEntries, db.exercises, db.workouts, db.exerciseLogs, async () => {
        const entries = await ordered(weekday).toArray();
        if (!entries.length) return [];
        const [workout, exercises] = await Promise.all([
          findWorkout(db, localDate, weekday),
          db.exercises.bulkGet(entries.map((entry) => entry.exerciseId))
        ]);
        return Promise.all(entries.map(async (entry, index) => {
          const exercise = exercises[index];
          if (!exercise) throw new Error('Routine references a missing exercise');
          const currentLog = workout ? await db.exerciseLogs.get([workout.id, exercise.id]) : undefined;
          if (currentLog) {
            return { entry, exercise, completed: true, recordedSet: currentLog.sets.at(-1) ?? null, reference: null };
          }
          const previousLog = await db.exerciseLogs.where('[exerciseId+completedAt]').between(
            [exercise.id, Dexie.minKey], [exercise.id, Dexie.maxKey], true, true
          ).reverse().first();
          const previousWorkout = previousLog ? await db.workouts.get(previousLog.workoutId) : undefined;
          const set = previousLog?.sets.at(-1);
          const reference = set && previousWorkout ? { localDate: previousWorkout.localDate, set } : null;
          return { entry, exercise, completed: false, recordedSet: null, reference };
        }));
      });
    }
  };
}
