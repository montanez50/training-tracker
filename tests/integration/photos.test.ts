import 'fake-indexeddb/auto';
import assert from 'node:assert/strict';
import test, { type TestContext } from 'node:test';
import { createDatabase } from '../../src/lib/db/schema.ts';
import { createRoutineRepository } from '../../src/lib/db/routines.ts';
import { createLoggerRepository } from '../../src/lib/db/logger.ts';
import { cropFor, settingsFor, resizedDimensions } from '../../src/lib/domain/photos.ts';
import { imageFormat, digestPhoto, normalizePhoto, prepareThumbnail } from '../../src/lib/features/photos/processing.ts';
import type { PreparedPhoto } from '../../src/lib/domain/photos.ts';

const details = { nickname: 'Remo', setupNotes: 'Asiento 4', unit: 'kg' as const, stepMilli: 2500 };
const targets = { targetSets: 2, targetReps: 10 };
const crop = { x: 0.1, y: 0, width: 0.8, height: 1 };

async function image(content: string, thumb = 'thumbnail'): Promise<PreparedPhoto> {
  const blob = new Blob([content], { type: 'image/webp' });
  return {
    photo: { id: await digestPhoto(blob), blob, mime: blob.type, width: 1200, height: 800 },
    thumbnail: new Blob([thumb], { type: 'image/webp' }), crop
  };
}

function setup(t: TestContext) {
  const db = createDatabase(`photos-${crypto.randomUUID()}`);
  t.after(() => db.delete());
  return { db, routines: createRoutineRepository(db) };
}

test('resizing never upscales and the normalized crop round-trips with a 6:5 aspect', () => {
  assert.deepEqual(resizedDimensions(4800, 3600), { width: 1600, height: 1200 });
  assert.deepEqual(resizedDimensions(400, 900), { width: 400, height: 900 });
  const settings = { zoom: 2, horizontal: 0.8, vertical: 0.1 };
  for (const [width, height] of [[1600, 1200], [1200, 1600]]) {
    const crop = cropFor(width, height, settings);
    assert.ok(Math.abs(crop.width * width / (crop.height * height) - 6 / 5) < 1e-9);
    assert.ok(crop.x + crop.width <= 1 && crop.y + crop.height <= 1);
    assert.ok(Math.abs(settingsFor(width, height, crop).horizontal - 0.8) < 1e-9);
    assert.ok(Math.abs(settingsFor(width, height, crop).vertical - 0.1) < 1e-9);
  }
});

test('rejects non-raster signatures and hashes bytes rather than names or timestamps', async () => {
  assert.equal(imageFormat(new Uint8Array([255, 216, 255, 5])), 'image/jpeg');
  assert.equal(imageFormat(new TextEncoder().encode('RIFF----WEBP')), 'image/webp');
  assert.equal(imageFormat(new TextEncoder().encode('<svg/>')), null);
  const first = await image('same bytes');
  assert.equal(first.photo.id, (await image('same bytes', 'different thumbnail')).photo.id);
  assert.notEqual(first.photo.id, (await image('other bytes')).photo.id);
});

test('deduplicates full images and removes an old blob only after its last exercise reference changes', async (t) => {
  const { db, routines } = setup(t);
  const original = await image('original');
  const replacement = await image('replacement');
  const a = await routines.create(1, details, targets, original);
  const b = await routines.create(1, details, targets, original);
  await routines.assign(2, a, targets);
  assert.equal(await db.photos.count(), 1);
  const expected = { photoId: original.photo.id, crop };
  await routines.update(1, a, details, targets, { image: replacement, expected });
  assert.equal(await db.photos.count(), 2);
  assert.equal((await routines.readDay(2, '2027-01-05'))[0].exercise.photoId, replacement.photo.id);
  await routines.update(1, b, details, targets, { image: replacement, expected });
  assert.deepEqual(await db.photos.toCollection().primaryKeys(), [replacement.photo.id]);
});

test('a failed replacement restores the old photo, thumbnail, and exercise details', async (t) => {
  const { db, routines } = setup(t);
  const original = await image('original');
  const replacement = await image('replacement');
  const id = await routines.create(1, details, targets, original);
  const fail = () => { throw new Error('storage unavailable'); };
  db.photos.hook('deleting', fail);
  try {
    await assert.rejects(routines.update(1, id, { ...details, nickname: 'Renamed' }, { ...targets, targetSets: 4 },
      { image: replacement, expected: { photoId: original.photo.id, crop } }), /storage unavailable/);
  } finally {
    db.photos.hook('deleting').unsubscribe(fail);
  }
  assert.equal((await db.exercises.get(id))?.nickname, details.nickname);
  assert.equal(await (await db.exercises.get(id))?.thumbnail?.text(), 'thumbnail');
  assert.equal((await db.routineEntries.get([1, id]))?.targetSets, 2);
  assert.deepEqual(await db.photos.toCollection().primaryKeys(), [original.photo.id]);
});

test('recropping preserves the full image and log, and a stale editor cannot replace the newer crop', async (t) => {
  const { db, routines } = setup(t);
  const original = await image('full image');
  const id = await routines.create(1, details, targets, original);
  const logger = createLoggerRepository(db);
  const key = { localDate: '2027-01-05', routineWeekday: 1 as const, exerciseId: id };
  const { draft } = await logger.read(key);
  const log = await logger.commit({ ...draft, rows: [{ weightText: '12', repsText: '8' }] }, null, null, true);
  const expected = { photoId: original.photo.id, crop };
  const recropped = { ...original, crop: { x: 0.3, y: 0.2, width: 0.4, height: 0.6 }, thumbnail: new Blob(['recrop']) };
  await routines.update(1, id, details, targets, { image: recropped, expected });
  await assert.rejects(routines.update(1, id, details, targets, { image: original, expected }), { name: 'PhotoConflict' });
  assert.equal(await (await db.exercises.get(id))?.thumbnail?.text(), 'recrop');
  const session = await logger.read(key);
  assert.equal(await session.photo?.text(), 'full image');
  assert.deepEqual(session.log, log);
  assert.equal(await db.photos.count(), 1);
});

test('two editors racing on the same exercise persist only the winning photo bundle', async (t) => {
  const { db, routines } = setup(t);
  const other = createDatabase(db.name);
  const [original, a, b] = await Promise.all([image('original'), image('one'), image('two')]);
  const id = await routines.create(1, details, targets, original);
  const expected = { photoId: original.photo.id, crop };
  try {
    const writes = await Promise.allSettled([
      routines.update(1, id, { ...details, nickname: 'One' }, targets, { image: a, expected }),
      createRoutineRepository(other).update(1, id, { ...details, nickname: 'Two' },
        { ...targets, targetSets: 5 }, { image: b, expected })
    ]);
    const first = writes[0].status === 'fulfilled';
    const loser = writes[first ? 1 : 0];
    assert.equal(loser.status, 'rejected');
    assert.equal(loser.reason.name, 'PhotoConflict');
    assert.deepEqual(await other.photos.toCollection().primaryKeys(), [first ? a.photo.id : b.photo.id]);
    assert.equal((await other.exercises.get(id))?.nickname, first ? 'One' : 'Two');
    assert.equal((await other.routineEntries.get([1, id]))?.targetSets, first ? 2 : 5);
  } finally { other.close(); }
});

test('creating an assignment can fail after photo insertion without leaving an orphan', async (t) => {
  const { db, routines } = setup(t);
  const prepared = await image('new photo');
  const fail = () => { throw new Error('Assignment write failed'); };
  db.routineEntries.hook('creating', fail);
  try {
    await assert.rejects(routines.create(1, details, targets, prepared), /Assignment write failed/);
    assert.deepEqual(await Promise.all([db.exercises.count(), db.routineEntries.count(), db.photos.count()]), [0, 0, 0]);
  } finally { db.routineEntries.hook('creating').unsubscribe(fail); }
});

test('codec requests oriented decoding, writes bounded dimensions, and falls back to JPEG', async (t) => {
  let dims = [1200, 2000];
  const draws: number[][] = [];
  const originalBitmap = Object.getOwnPropertyDescriptor(globalThis, 'createImageBitmap');
  const originalDocument = Object.getOwnPropertyDescriptor(globalThis, 'document');
  t.after(() => {
    for (const [key, descriptor] of [['createImageBitmap', originalBitmap], ['document', originalDocument]] as const) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else Reflect.deleteProperty(globalThis, key);
    }
  });
  Object.defineProperty(globalThis, 'createImageBitmap', { configurable: true, value: async (_: Blob, options: unknown) => {
    assert.deepEqual(options, { imageOrientation: 'from-image' });
    return { width: dims[0], height: dims[1], close() {} };
  } });
  Object.defineProperty(globalThis, 'document', { configurable: true, value: { createElement: () => ({
    width: 0, height: 0,
    getContext: () => ({ fillRect() {}, drawImage(_: unknown, ...args: number[]) { draws.push(args); } }),
    toBlob(callback: (blob: Blob) => void, type: string) {
      callback(new Blob([`${this.width}×${this.height}`], { type: type === 'image/webp' ? 'image/png' : type }));
    }
  }) } });
  const input = new Blob([Uint8Array.of(255, 216, 255)]);
  const full = await normalizePhoto(input);
  assert.deepEqual([full.width, full.height, full.mime], [960, 1600, 'image/jpeg']);
  assert.equal(full.id, await digestPhoto(full.blob));
  dims = [960, 1600];
  const thumb = await prepareThumbnail(full, { x: 0.25, y: 0.25, width: 0.5, height: 0.5 });
  assert.equal(await thumb.thumbnail.text(), '240×200');
  assert.deepEqual(draws, [[0, 0, 960, 1600], [240, 400, 480, 800, 0, 0, 240, 200]]);
  dims = [8000, 8000];
  await assert.rejects(normalizePhoto(input), { reason: 'dimensions' });
  await assert.rejects(normalizePhoto(new Blob([])), { reason: 'size' });
  await assert.rejects(normalizePhoto(new Blob(['<svg/>'], { type: 'image/jpeg' })), { reason: 'format' });
});
