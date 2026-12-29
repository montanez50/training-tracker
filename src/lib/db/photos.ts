import { sameCrop, type PhotoChange, type PreparedPhoto } from '../domain/photos.ts';
import type { Exercise } from '../domain/types.ts';
import type { TrackerDatabase } from './schema.ts';

export class PhotoConflict extends Error {
  override name = 'PhotoConflict';
  constructor() { super('The exercise photo changed'); }
}

/** Called only within the exercise write transaction, after image encoding. */
export async function attachPhoto(db: TrackerDatabase, prepared: PreparedPhoto) {
  const { photo, crop, thumbnail } = prepared;
  if (!await db.photos.get(photo.id)) await db.photos.add({ ...photo });
  return { photoId: photo.id, crop: { ...crop }, thumbnail };
}

export function requireSamePhoto(exercise: Exercise, change: PhotoChange) {
  if (exercise.photoId !== change.expected.photoId || !sameCrop(exercise.crop, change.expected.crop)) {
    throw new PhotoConflict();
  }
}

export async function removeOrphanedPhoto(db: TrackerDatabase, previous: string | null, replacement: string) {
  if (previous && previous !== replacement && !await db.exercises.where('photoId').equals(previous).count()) {
    await db.photos.delete(previous);
  }
}
