import type { BackupData, ValidatedBackup } from '../features/backup/format.ts';
import { initialGeneration, requireGeneration, GenerationChanged } from './generation.ts';
import type { TrackerDatabase } from './schema.ts';

export const backupCollections = ['routineEntries', 'exercises', 'photos', 'workouts', 'exerciseLogs', 'drafts'] as const;
export type BackupCounts = Record<(typeof backupCollections)[number], number>;

export function countBackup(data: BackupData): BackupCounts {
  return {
    routineEntries: data.routineEntries.length, exercises: data.exercises.length, photos: data.photos.length,
    workouts: data.workouts.length, exerciseLogs: data.exerciseLogs.length, drafts: data.drafts.length
  };
}

export function createBackupRepository(db: TrackerDatabase) {
  const tables = [...backupCollections.map((name) => db[name]), db.appState];
  return {
    read() {
      return db.transaction('r', tables, async () => {
        const [routineEntries, exercises, photos, workouts, exerciseLogs, drafts, state] = await Promise.all([
          db.routineEntries.toArray(), db.exercises.toArray(), db.photos.toArray(), db.workouts.toArray(),
          db.exerciseLogs.toArray(), db.drafts.toArray(), db.appState.get('main')
        ]);
        const data: BackupData = { routineEntries, exercises, photos, workouts, exerciseLogs, drafts, keepAwake: state?.keepAwake ?? false };
        return { data, generation: state?.dataGeneration ?? initialGeneration };
      });
    },

    preview() {
      return db.transaction('r', tables, async () => {
        const [routineEntries, exercises, photos, workouts, exerciseLogs, drafts, state] = await Promise.all([
          db.routineEntries.count(), db.exercises.count(), db.photos.count(), db.workouts.count(),
          db.exerciseLogs.count(), db.drafts.count(), db.appState.get('main')
        ]);
        return {
          counts: { routineEntries, exercises, photos, workouts, exerciseLogs, drafts },
          generation: state?.dataGeneration ?? initialGeneration
        };
      });
    },

    async replace(backup: ValidatedBackup, expectedGeneration: string, expectedCounts?: BackupCounts) {
      const { data } = backup;
      const generation = crypto.randomUUID();
      await db.transaction('rw', tables, async () => {
        await requireGeneration(db, expectedGeneration);
        if (expectedCounts) {
          const counts = await Promise.all(backupCollections.map((name) => db[name].count()));
          if (backupCollections.some((name, index) => expectedCounts[name] !== counts[index])) throw new GenerationChanged();
        }
        for (const table of tables) await table.clear();
        await db.photos.bulkAdd(data.photos);
        await db.exercises.bulkAdd(data.exercises);
        await db.routineEntries.bulkAdd(data.routineEntries);
        await db.workouts.bulkAdd(data.workouts);
        await db.exerciseLogs.bulkAdd(data.exerciseLogs);
        await db.drafts.bulkAdd(data.drafts);
        await db.appState.add({ key: 'main', keepAwake: data.keepAwake, dataGeneration: generation, timer: null });
      });
      return generation;
    }
  };
}
