import type { AppState } from '../domain/types.ts';
import type { TrackerDatabase } from './schema.ts';
import { initialGeneration, requireGeneration } from './generation.ts';

export type RestTimer = NonNullable<AppState['timer']>;
export type RestDuration = RestTimer['durationSeconds'];
export const restPresets = [60, 90, 120] as const;

function initialState(): AppState {
  return { key: 'main', keepAwake: false, dataGeneration: initialGeneration, timer: null };
}

export function createRestRepository(db: TrackerDatabase) {
  const read = () => db.appState.get('main');
  return {
    read,

    async start(durationSeconds: RestDuration, startAt?: number, generation?: string) {
      if (!restPresets.includes(durationSeconds)) throw new RangeError('Invalid rest duration');
      return db.transaction('rw', db.appState, async () => {
        await requireGeneration(db, generation);
        const state = await read() ?? initialState();
        const timer = { id: crypto.randomUUID(), durationSeconds,
          deadlineAt: (startAt ?? Date.now()) + durationSeconds * 1000, finishedAt: null };
        await db.appState.put({ ...state, timer });
        return timer;
      });
    },

    async stop(id: string) {
      return db.transaction('rw', db.appState, async () => {
        const state = await read();
        if (state?.timer?.id !== id) return false;
        await db.appState.put({ ...state, timer: null });
        return true;
      });
    },

    async finish(id: string, now: number) {
      return db.transaction('rw', db.appState, async () => {
        const state = await read();
        const timer = state?.timer;
        if (!state || !timer || timer.id !== id || timer.finishedAt !== null || now < timer.deadlineAt) return false;
        await db.appState.put({ ...state, timer: { ...timer, finishedAt: now } });
        return true;
      });
    },

    async setKeepAwake(enabled: boolean, generation?: string) {
      await db.transaction('rw', db.appState, async () => {
        await requireGeneration(db, generation);
        const state = await read() ?? initialState();
        if (state.keepAwake !== enabled) await db.appState.put({ ...state, keepAwake: enabled });
      });
    }
  };
}
