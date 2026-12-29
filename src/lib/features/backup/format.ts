import type { Crop, Draft, Exercise, ExerciseLog, Photo, RecordedSet, RoutineEntry, Workout } from '../../domain/types.ts';
import { isWorkoutDate, isWeekday } from '../../domain/workout-date.ts';
import { matchesSavedSettings } from '../../domain/sets.ts';
import { PHOTO_LONG_EDGE, THUMBNAIL_HEIGHT, THUMBNAIL_WIDTH } from '../../domain/photos.ts';
import { digestPhoto, imageFormat, inspectStoredImage } from '../photos/processing.ts';

export const MAX_BACKUP_BYTES = 32 * 1024 * 1024;
const MAX_IMAGE_BYTES = 4 * 1024 * 1024;
const FORMAT = 'training-tracker';
const VERSION = 1;
const arrays = ['routineEntries', 'exercises', 'photos', 'workouts', 'exerciseLogs', 'drafts'] as const;
type WireImage = { mime: string; base64: string };
type WireExercise = Omit<Exercise, 'thumbnail'> & { thumbnail: WireImage | null };
type WirePhoto = Omit<Photo, 'blob'> & { blob: WireImage };
type WireData = Omit<BackupData, 'exercises' | 'photos'> & { exercises: WireExercise[]; photos: WirePhoto[] };
const verified: unique symbol = Symbol('verified backup');

export type BackupData = {
  routineEntries: RoutineEntry[]; exercises: Exercise[]; photos: Photo[]; workouts: Workout[];
  exerciseLogs: ExerciseLog[]; drafts: Draft[]; keepAwake: boolean;
};
export type ValidatedBackup = { data: BackupData; exportedAt: string; [verified]: true };

export class BackupError extends Error {
  readonly code: 'invalid' | 'version' | 'size';
  constructor(code: BackupError['code']) {
    super(code);
    this.code = code;
  }
}

type Item = Record<string, unknown>;
type Inspector = (blob: Blob) => Promise<{ width: number; height: number }>;

function demand(condition: unknown): asserts condition {
  if (!condition) throw new BackupError('invalid');
}

function record(value: unknown, keys: string, optional: string[] = []): Item {
  demand(value !== null && typeof value === 'object' && !Array.isArray(value));
  const item = value as Item;
  const required = keys.split(' ');
  demand(required.every((key) => Object.hasOwn(item, key)));
  demand(Object.keys(item).every((key) => required.includes(key) || optional.includes(key)));
  return item;
}

function list(value: unknown, limit = 25_000) {
  demand(Array.isArray(value));
  if (value.length > limit) throw new BackupError('size');
  return value as unknown[];
}

const text = (value: unknown): value is string => typeof value === 'string';
const id = (value: unknown): value is string => text(value) && value.length > 0 && value.length <= 200;
const natural = (value: unknown): value is number => typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
const positive = (value: unknown): value is number => natural(value) && value > 0;
const unit = (value: unknown) => value === 'kg' || value === 'lb';
const day = (value: unknown) => text(value) && isWorkoutDate(value);
const weekday = (value: unknown) => typeof value === 'number' && isWeekday(value);
const mime = (value: unknown) => value === 'image/webp' || value === 'image/jpeg';

function cropValid(value: unknown): value is Crop {
  const { x, y, width, height } = record(value, 'x y width height');
  const normalized = (n: unknown): n is number => typeof n === 'number' && n >= 0 && n <= 1;
  return normalized(x) && normalized(y) && normalized(width) && normalized(height) &&
    width > 0 && height > 0 && x + width <= 1 + 1e-10 && y + height <= 1 + 1e-10;
}

function setValid(value: unknown): value is RecordedSet {
  const set = record(value, 'weightMilli reps unit');
  return natural(set.weightMilli) && positive(set.reps) && unit(set.unit);
}

function wireImage(value: unknown) {
  const image = record(value, 'mime base64');
  demand(mime(image.mime) && text(image.base64) && image.base64.length > 0);
  if (image.base64.length > Math.ceil(MAX_IMAGE_BYTES / 3) * 4) throw new BackupError('size');
}

function validateRecords(value: unknown): WireData {
  const data = record(value, `${arrays.join(' ')} keepAwake`);
  demand(typeof data.keepAwake === 'boolean');
  for (const key of arrays) list(data[key]);
  for (const value of data.routineEntries as unknown[]) {
    const item = record(value, 'weekday exerciseId sortOrder targetSets targetReps');
    demand(weekday(item.weekday) && id(item.exerciseId) && natural(item.sortOrder) &&
      positive(item.targetSets) && positive(item.targetReps));
  }
  for (const value of data.exercises as unknown[]) {
    const item = record(value, 'id nickname setupNotes unit stepMilli photoId crop thumbnail createdAt updatedAt');
    demand(id(item.id) && (item.nickname === null || text(item.nickname)) && text(item.setupNotes) &&
      unit(item.unit) && positive(item.stepMilli) && natural(item.createdAt) && natural(item.updatedAt));
    if (item.photoId === null) demand(item.crop === null && item.thumbnail === null);
    else {
      demand(id(item.photoId) && cropValid(item.crop));
      wireImage(item.thumbnail);
    }
  }
  for (const value of data.photos as unknown[]) {
    const item = record(value, 'id blob mime width height');
    demand(text(item.id) && /^[0-9a-f]{64}$/.test(item.id) && mime(item.mime) &&
      positive(item.width) && positive(item.height) && Math.max(item.width, item.height) <= PHOTO_LONG_EDGE);
    wireImage(item.blob);
    demand((item.blob as WireImage).mime === item.mime);
  }
  for (const value of data.workouts as unknown[]) {
    const item = record(value, 'id localDate routineWeekday startedAt updatedAt');
    demand(id(item.id) && day(item.localDate) && weekday(item.routineWeekday) && natural(item.startedAt) &&
      natural(item.updatedAt) && item.updatedAt >= item.startedAt);
  }
  for (const value of data.exerciseLogs as unknown[]) {
    const item = record(value, 'workoutId exerciseId completedAt updatedAt plannedSets sets comparisonBaseline');
    demand(id(item.workoutId) && id(item.exerciseId) && natural(item.completedAt) && natural(item.updatedAt) &&
      item.updatedAt >= item.completedAt && positive(item.plannedSets));
    const sets = list(item.sets, 10_000);
    demand(sets.length > 0 && sets.every(setValid));
    demand(sets.every((set) => set.unit === sets[0].unit));
    if (item.comparisonBaseline !== null) {
      const comparison = record(item.comparisonBaseline, 'workoutId completedAt topSet');
      demand(id(comparison.workoutId) && natural(comparison.completedAt) && setValid(comparison.topSet));
    }
  }
  for (const value of data.drafts as unknown[]) {
    const item = record(value, 'localDate routineWeekday exerciseId plannedSets unit rows baseLogUpdatedAt updatedAt', ['revision']);
    demand(day(item.localDate) && weekday(item.routineWeekday) && id(item.exerciseId) && positive(item.plannedSets) &&
      unit(item.unit) && natural(item.updatedAt) && (item.baseLogUpdatedAt === null || natural(item.baseLogUpdatedAt)) &&
      (!Object.hasOwn(item, 'revision') || id(item.revision)));
    for (const value of list(item.rows, 10_000)) {
      const row = record(value, 'weightText repsText');
      demand(text(row.weightText) && text(row.repsText));
    }
  }
  const typed = data as unknown as WireData;
  validateReferences(typed);
  return typed;
}

const pair = (...values: (string | number)[]) => JSON.stringify(values);

function index<T>(rows: T[], key: (row: T) => string) {
  const items = new Map(rows.map((row) => [key(row), row]));
  demand(items.size === rows.length);
  return items;
}

function validateReferences(data: WireData) {
  const exercises = index(data.exercises, (exercise) => exercise.id);
  const photos = index(data.photos, (photo) => photo.id);
  const workouts = index(data.workouts, (workout) => workout.id);
  const dates = index(data.workouts, (workout) => pair(workout.localDate, workout.routineWeekday));
  const logs = index(data.exerciseLogs, (log) => pair(log.workoutId, log.exerciseId));
  index(data.routineEntries, (entry) => pair(entry.weekday, entry.exerciseId));
  index(data.drafts, (draft) => pair(draft.localDate, draft.routineWeekday, draft.exerciseId));

  for (const entry of data.routineEntries) demand(exercises.has(entry.exerciseId));
  const usedPhotos = new Set<string>();
  for (const exercise of data.exercises) {
    if (exercise.photoId === null) continue;
    demand(photos.has(exercise.photoId));
    usedPhotos.add(exercise.photoId);
  }
  demand(usedPhotos.size === photos.size);
  for (const log of data.exerciseLogs) {
    demand(workouts.has(log.workoutId) && exercises.has(log.exerciseId));
    const baseline = log.comparisonBaseline;
    if (baseline) {
      const prior = logs.get(pair(baseline.workoutId, log.exerciseId));
      demand(prior && prior.completedAt === baseline.completedAt && (
        baseline.completedAt < log.completedAt || (baseline.completedAt === log.completedAt && baseline.workoutId < log.workoutId)));
    }
  }
  for (const draft of data.drafts) {
    demand(exercises.has(draft.exerciseId));
    const workout = dates.get(pair(draft.localDate, draft.routineWeekday));
    const log = workout ? logs.get(pair(workout.id, draft.exerciseId)) : undefined;
    demand((log?.updatedAt ?? null) === draft.baseLogUpdatedAt);
    if (log) demand(matchesSavedSettings(draft, log));
  }
}

async function encodeImage(blob: Blob): Promise<WireImage> {
  if (blob.size > MAX_IMAGE_BYTES) throw new BackupError('size');
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let base64 = '';
  // Divisible by three, so padding is only emitted for the last chunk.
  for (let start = 0; start < bytes.length; start += 24_576) {
    base64 += btoa(String.fromCharCode(...bytes.subarray(start, start + 24_576)));
  }
  return { mime: blob.type, base64 };
}

async function restoreImage(image: WireImage, width: number, height: number, inspect: Inspector) {
  const { base64 } = image;
  try {
    demand(base64.length % 4 === 0);
    const bytes = Uint8Array.from(atob(base64), (char) => char.charCodeAt(0));
    if (bytes.length > MAX_IMAGE_BYTES) throw new BackupError('size');
    demand(imageFormat(bytes.subarray(0, 128)) === image.mime);
    const blob = new Blob([bytes], { type: image.mime });
    const dimensions = await inspect(blob);
    demand(dimensions.width === width && dimensions.height === height);
    return blob;
  } catch (cause) {
    if (cause instanceof BackupError) throw cause;
    throw new BackupError('invalid');
  }
}

export async function encodeBackup(data: BackupData, at = new Date()) {
  let binaryBytes = 0;
  for (const photo of data.photos) binaryBytes += photo.blob.size;
  for (const exercise of data.exercises) binaryBytes += exercise.thumbnail?.size ?? 0;
  if (Math.ceil(binaryBytes / 3) * 4 > MAX_BACKUP_BYTES) throw new BackupError('size');
  const photos: WirePhoto[] = [];
  for (const photo of data.photos) photos.push({ ...photo, blob: await encodeImage(photo.blob) });
  const exercises: WireExercise[] = [];
  for (const exercise of data.exercises) exercises.push({
    ...exercise, thumbnail: exercise.thumbnail ? await encodeImage(exercise.thumbnail) : null
  });
  const wire = validateRecords({ ...data, photos, exercises });
  const result = new Blob([JSON.stringify({ format: FORMAT, version: VERSION, exportedAt: at.toISOString(), data: wire })],
    { type: 'application/json' });
  if (result.size > MAX_BACKUP_BYTES) throw new BackupError('size');
  return result;
}

export async function validateBackup(file: Pick<Blob, 'size' | 'text'>, inspect: Inspector = inspectStoredImage): Promise<ValidatedBackup> {
  if (file.size > MAX_BACKUP_BYTES) throw new BackupError('size');
  let value: unknown;
  try { value = JSON.parse(await file.text()); }
  catch { throw new BackupError('invalid'); }
  const document = record(value, 'format version exportedAt data');
  if (document.format !== FORMAT || document.version !== VERSION) throw new BackupError('version');
  const exportedAt = document.exportedAt;
  demand(text(exportedAt) && Number.isFinite(Date.parse(exportedAt)) && new Date(exportedAt).toISOString() === exportedAt);
  const data = validateRecords(document.data);
  const photos: Photo[] = [];
  // Decode at most one raster at a time and only before the replacement transaction.
  for (const photo of data.photos) {
    const blob = await restoreImage(photo.blob, photo.width, photo.height, inspect);
    demand(await digestPhoto(blob) === photo.id);
    photos.push({ ...photo, blob });
  }
  const exercises: Exercise[] = [];
  for (const exercise of data.exercises) exercises.push({
    ...exercise, thumbnail: exercise.thumbnail ? await restoreImage(exercise.thumbnail, THUMBNAIL_WIDTH, THUMBNAIL_HEIGHT, inspect) : null
  });
  return { data: { ...data, exercises, photos }, exportedAt, [verified]: true };
}
