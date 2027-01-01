import { Dexie } from 'dexie';
import type { DatedSet, Draft, Exercise, ExerciseLog, RoutineEntry, WeightUnit } from '../domain/types.ts';
import { isWeekday, isWorkoutDate } from '../domain/workout-date.ts';
import { collectSets, emptySetRow, matchesSavedSettings, weightText } from '../domain/sets.ts';
import { topSet } from '../domain/progress.ts';
import type { TrackerDatabase } from './schema.ts';
import { findWorkout, getWorkoutForDate } from './workouts.ts';
import { requireGeneration } from './generation.ts';

export type LoggerKey = Pick<Draft, 'localDate' | 'routineWeekday' | 'exerciseId'>;
type Baseline = ExerciseLog['comparisonBaseline'];
type DraftRevision = string | null;
export type RecentSession = { localDate: string; log: ExerciseLog };
export type LoggerSession = {
  exercise: Exercise; photo: Blob | null; log: ExerciseLog | null; targetReps: number;
  draft: Draft; draftRevision: DraftRevision; baseline: Baseline; recent: RecentSession[];
  baselineDate: string | null;
  prefilledFrom: DatedSet | null;
};

export class LoggerConflict extends Error {
  override name = 'LoggerConflict';
  constructor() { super('The draft, session, or comparison changed'); }
}

function draftKey(key: LoggerKey): [string, LoggerKey['routineWeekday'], string] {
  if (!isWorkoutDate(key.localDate) || !isWeekday(key.routineWeekday) || !key.exerciseId) {
    throw new RangeError('Invalid logger key');
  }
  return [key.localDate, key.routineWeekday, key.exerciseId];
}

function revisionOf(draft: Draft | undefined): DraftRevision {
  return draft ? draft.revision ?? `legacy:${draft.updatedAt}` : null;
}

function seedDraft(key: LoggerKey, exercise: Exercise, entry: RoutineEntry, current: ExerciseLog | null, template?: ExerciseLog): Draft {
  const unit = current?.sets[0]?.unit ?? exercise.unit;
  const recorded = current?.sets ?? template?.sets ?? [];
  const plannedSets = current?.plannedSets ?? entry.targetSets;
  const rows = recorded.map((set) => ({ weightText: weightText(set.weightMilli), repsText: String(set.reps) }));
  // Avoid allocating huge placeholder arrays from a routine target. Additional rows remain user-controlled.
  while (rows.length < Math.min(plannedSets, 50)) rows.push(emptySetRow());
  if (!rows.length) rows.push(emptySetRow());
  return { ...key, plannedSets, unit, rows, baseLogUpdatedAt: current?.updatedAt ?? null, updatedAt: 0 };
}

function snapshot(log?: ExerciseLog): Baseline {
  const best = topSet(log?.sets ?? []);
  return log && best ? { workoutId: log.workoutId, completedAt: log.completedAt, topSet: { ...best } } : null;
}

function sameBaseline(first: Baseline, second: Baseline) {
  if (!first || !second) return first === second;
  return first.workoutId === second.workoutId && first.completedAt === second.completedAt &&
    first.topSet.weightMilli === second.topSet.weightMilli && first.topSet.reps === second.topSet.reps &&
    first.topSet.unit === second.topSet.unit;
}

export function createLoggerRepository(db: TrackerDatabase, generation?: string) {
  async function findLog(key: LoggerKey) {
    const workout = await findWorkout(db, key.localDate, key.routineWeekday);
    const log = workout ? await db.exerciseLogs.get([workout.id, key.exerciseId]) : undefined;
    return { workout, log: log ?? null };
  }

  async function authenticExercise(key: LoggerKey) {
    const [entry, exercise] = await Promise.all([
      db.routineEntries.get([key.routineWeekday, key.exerciseId]), db.exercises.get(key.exerciseId)
    ]);
    if (!entry || !exercise) throw new LoggerConflict();
    return { entry, exercise };
  }

  function previousLogs(key: LoggerKey, workoutId?: string, current?: ExerciseLog | null, limit = 5) {
    return db.exerciseLogs.where('[exerciseId+completedAt]').between(
      [key.exerciseId, Dexie.minKey], [key.exerciseId, Dexie.maxKey], true, true
    ).reverse().filter((log) => log.workoutId !== workoutId && (!current ||
      log.completedAt < current.completedAt ||
      (log.completedAt === current.completedAt && log.workoutId < current.workoutId))).limit(limit).toArray();
  }

  async function checkDraft(draft: Draft, expectedDraftRevision: DraftRevision, current: ExerciseLog | null) {
    const stored = await db.drafts.get(draftKey(draft));
    if (revisionOf(stored) !== expectedDraftRevision || (current?.updatedAt ?? null) !== draft.baseLogUpdatedAt) {
      throw new LoggerConflict();
    }
    return stored;
  }

  function validateUnit(unit: WeightUnit) {
    if (unit !== 'kg' && unit !== 'lb') throw new RangeError('Invalid unit');
  }

  return {
    read(key: LoggerKey): Promise<LoggerSession> {
      const id = draftKey(key);
      return db.transaction('r', [db.drafts, db.workouts, db.exerciseLogs, db.exercises, db.routineEntries, db.photos, db.appState], async () => {
        await requireGeneration(db, generation);
        const [{ exercise, entry }, { workout, log }, savedDraft] = await Promise.all([
          authenticExercise(key), findLog(key), db.drafts.get(id)
        ]);
        const [previous, photo] = await Promise.all([
          previousLogs(key, workout?.id, log), exercise.photoId ? db.photos.get(exercise.photoId) : undefined
        ]);
        const recent = await Promise.all(previous.map(async (previousLog) => {
          const record = await db.workouts.get(previousLog.workoutId);
          return record ? { localDate: record.localDate, log: previousLog } : null;
        }));
        const latest = previous[0];
        const template = !log && !savedDraft && latest?.sets[0]?.unit === exercise.unit ? latest : undefined;
        const sourceSet = template?.sets.at(-1);
        const baseline = log ? log.comparisonBaseline : snapshot(latest);
        const baselineDate = baseline
          ? (recent.find((session) => session?.log.workoutId === baseline.workoutId)?.localDate ??
            (await db.workouts.get(baseline.workoutId))?.localDate ?? null)
          : null;
        return {
          exercise, photo: photo?.blob ?? null, log, targetReps: entry.targetReps,
          draft: savedDraft ?? seedDraft(key, exercise, entry, log, template),
          prefilledFrom: sourceSet && recent[0] ? { localDate: recent[0].localDate, set: sourceSet } : null,
          draftRevision: revisionOf(savedDraft),
          baseline, baselineDate,
          recent: recent.filter((session): session is RecentSession => session !== null)
        };
      });
    },

    async persistDraft(draft: Draft, expectedDraftRevision: DraftRevision) {
      const id = draftKey(draft);
      validateUnit(draft.unit);
      return db.transaction('rw', [db.drafts, db.workouts, db.exerciseLogs, db.exercises, db.routineEntries, db.appState], async () => {
        await requireGeneration(db, generation);
        const [{ log }] = await Promise.all([findLog(draft), authenticExercise(draft)]);
        const stored = await checkDraft(draft, expectedDraftRevision, log);
        // A wall-clock timestamp can recur after the draft is deleted and recreated.
        const revision = crypto.randomUUID();
        const updatedAt = Math.max(Date.now(), (stored?.updatedAt ?? 0) + 1);
        await db.drafts.put({ ...draft, rows: draft.rows.map((row) => ({ ...row })), updatedAt, revision });
        return revision;
      });
    },

    async discardDraft(key: LoggerKey, expectedDraftRevision: DraftRevision) {
      const id = draftKey(key);
      await db.transaction('rw', db.drafts, db.appState, async () => {
        await requireGeneration(db, generation);
        const stored = await db.drafts.get(id);
        if (revisionOf(stored) !== expectedDraftRevision) throw new LoggerConflict();
        if (stored) await db.drafts.delete(id);
      });
    },

    async draftExerciseIds(localDate: string, routineWeekday: LoggerKey['routineWeekday']) {
      if (!isWorkoutDate(localDate) || !isWeekday(routineWeekday)) throw new RangeError('Invalid routine day');
      const keys = await db.drafts.where('[localDate+routineWeekday+exerciseId]').between(
        [localDate, routineWeekday, Dexie.minKey], [localDate, routineWeekday, Dexie.maxKey], true, true
      ).primaryKeys();
      return keys.map(([, , exerciseId]) => exerciseId);
    },

    async olderDrafts(today: string) {
      return db.transaction('r', db.drafts, db.routineEntries, db.exercises, async () => {
        const drafts = await db.drafts.where('[localDate+routineWeekday+exerciseId]')
          .below([today, Dexie.minKey, Dexie.minKey]).reverse().toArray();
        const matches = await Promise.all(drafts.map(async (draft) => {
          const [entry, exercise] = await Promise.all([
            db.routineEntries.get([draft.routineWeekday, draft.exerciseId]), db.exercises.get(draft.exerciseId)
          ]);
          const { localDate, routineWeekday, exerciseId } = draft;
          return entry && exercise ? { key: { localDate, routineWeekday, exerciseId }, exercise } : null;
        }));
        return matches.filter((record): record is { key: LoggerKey; exercise: Exercise } => record !== null);
      });
    },

    async commit(draft: Draft, expectedDraftRevision: DraftRevision, expectedBaseline: Baseline, acceptPartial = false) {
      const id = draftKey(draft);
      validateUnit(draft.unit);
      if (!Number.isSafeInteger(draft.plannedSets) || draft.plannedSets <= 0) throw new RangeError('Invalid planned set count');
      const { sets, invalidRows } = collectSets(draft.rows, draft.unit);
      if (invalidRows.length) throw new RangeError('Invalid set');
      if (!sets.length) throw new RangeError('No complete sets');
      if (sets.length < draft.plannedSets && !acceptPartial) throw new RangeError('Partial session requires confirmation');
      return db.transaction('rw', [db.drafts, db.workouts, db.exerciseLogs, db.routineEntries, db.exercises, db.appState], async () => {
        await requireGeneration(db, generation);
        const [{ workout, log }] = await Promise.all([findLog(draft), authenticExercise(draft)]);
        await checkDraft(draft, expectedDraftRevision, log);
        if (log && !matchesSavedSettings(draft, log)) {
          throw new LoggerConflict();
        }
        const latest = log ? undefined : (await previousLogs(draft, workout?.id, null, 1))[0];
        const baseline = log ? log.comparisonBaseline : snapshot(latest);
        if (!sameBaseline(baseline, expectedBaseline)) throw new LoggerConflict();
        const now = Date.now();
        const target = workout ?? await getWorkoutForDate(db, draft.localDate, draft.routineWeekday, now);
        const completedAt = log?.completedAt ?? Math.max(now, (latest?.completedAt ?? 0) + 1);
        const updatedAt = Math.max(now, completedAt, (log?.updatedAt ?? 0) + 1);
        const saved = {
          workoutId: target.id, exerciseId: draft.exerciseId, completedAt, updatedAt,
          plannedSets: draft.plannedSets, sets, comparisonBaseline: baseline
        };
        await db.exerciseLogs.put(saved);
        await db.workouts.update(target.id, { updatedAt: Math.max(target.updatedAt, updatedAt) });
        await db.drafts.delete(id);
        return saved;
      });
    }
  };
}

export type LoggerRepository = ReturnType<typeof createLoggerRepository>;
