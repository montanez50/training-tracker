import type { TrackerDatabase } from './schema.ts';

export const initialGeneration = 'initial';
export const generationContext = Symbol('data generation');

export class GenerationChanged extends Error {
  override name = 'GenerationChanged';
  constructor() { super('The local data set was replaced'); }
}

export async function requireGeneration(db: TrackerDatabase, expected?: string) {
  if (expected !== undefined && ((await db.appState.get('main'))?.dataGeneration ?? initialGeneration) !== expected) {
    throw new GenerationChanged();
  }
}
