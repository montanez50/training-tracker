import 'fake-indexeddb/auto';
import assert from 'node:assert/strict';
import test, { type TestContext } from 'node:test';
import { createDatabase } from '../../src/lib/db/schema.ts';
import { createRoutineRepository } from '../../src/lib/db/routines.ts';
import { createLoggerRepository } from '../../src/lib/db/logger.ts';
import { createRestRepository } from '../../src/lib/db/rest.ts';
import { createBackupRepository } from '../../src/lib/db/backup.ts';
import { encodeBackup, validateBackup, MAX_BACKUP_BYTES } from '../../src/lib/features/backup/format.ts';
import { digestPhoto, inspectStoredImage } from '../../src/lib/features/photos/processing.ts';

const jpeg = (tag: number) => new Blob([Uint8Array.of(255, 216, 255, tag)], { type: 'image/jpeg' });
const inspect = async (blob: Blob) => {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  return bytes.at(-1) === 1 ? { width: 600, height: 500 } : { width: 240, height: 200 };
};
const key = { localDate: '2026-12-29', routineWeekday: 1 as const };
const details = { nickname: 'Prensa', setupNotes: 'Asiento 2', unit: 'kg' as const, stepMilli: 2500 };
const targets = { targetSets: 1, targetReps: 8 };

function setup(t: TestContext) {
  const db = createDatabase(`backup-${crypto.randomUUID()}`);
  t.after(() => db.delete());
  return { db, routines: createRoutineRepository(db), backup: createBackupRepository(db) };
}

async function seed(routines: ReturnType<typeof createRoutineRepository>, db: ReturnType<typeof createDatabase>) {
  const blob = jpeg(1);
  const exerciseId = await routines.create(1, details, targets, {
    photo: { id: await digestPhoto(blob), blob, mime: blob.type, width: 600, height: 500 },
    thumbnail: jpeg(2), crop: { x: 0, y: 0, width: 1, height: 1 }
  });
  const logger = createLoggerRepository(db);
  const open = await logger.read({ ...key, exerciseId });
  await logger.commit({ ...open.draft, rows: [{ weightText: '0', repsText: '8' }] }, null, null);
  const draft = await logger.read({ ...key, localDate: '2026-12-30', exerciseId });
  await logger.persistDraft({ ...draft.draft, rows: [{ weightText: '14,', repsText: '' }] }, null);
  const rest = createRestRepository(db);
  await rest.start(90, 1000);
  await rest.setKeepAwake(true);
  return exerciseId;
}

test('photo-bearing versioned backup round-trips byte-for-byte, without timer or generation', async (t) => {
  const source = setup(t), target = setup(t);
  const id = await seed(source.routines, source.db);
  const priorId = await target.routines.create(1, { ...details, nickname: 'Existing' }, targets);
  const outgoing = await source.backup.read();
  const blob = await encodeBackup(outgoing.data, new Date('2026-12-29T20:00:00.000Z'));
  const text = await blob.text();
  const parsed = JSON.parse(text);
  assert.equal(parsed.version, 1);
  assert.equal(parsed.data.keepAwake, true);
  assert.equal(typeof parsed.data.photos[0].blob.base64, 'string');
  assert.equal(typeof parsed.data.exercises[0].thumbnail.base64, 'string');
  assert.ok(!text.includes('deadlineAt') && !text.includes('dataGeneration'));
  const validated = await validateBackup(blob, inspect);
  const before = await target.backup.preview();
  assert.equal(before.counts.exercises, 1);
  await target.backup.replace(validated, before.generation);
  assert.equal(await target.db.exercises.get(priorId), undefined);
  assert.ok(await target.db.exercises.get(id));
  const incoming = await target.backup.read();
  assert.notEqual(incoming.generation, before.generation);
  assert.equal((await target.db.appState.get('main'))?.timer, null);
  assert.deepEqual(await (await encodeBackup(incoming.data, new Date(parsed.exportedAt))).text(), text);
});

test('rejects malformed, unsupported, oversized, duplicate, dangling, and tampered images before writing', async (t) => {
  const { db, routines, backup } = setup(t);
  await seed(routines, db);
  const good = await encodeBackup((await backup.read()).data);
  const text = await good.text();
  const file = (mutate: (record: any) => void) => {
    const document = JSON.parse(text);
    mutate(document);
    return new Blob([JSON.stringify(document)]);
  };
  await assert.rejects(validateBackup(new Blob(['{']), inspect), { code: 'invalid' });
  await assert.rejects(validateBackup(file((v) => { v.version = 2; }), inspect), { code: 'version' });
  await assert.rejects(validateBackup({ size: MAX_BACKUP_BYTES + 1, text: async () => assert.fail('must not read') }, inspect), { code: 'size' });
  for (const bad of [
    file((v) => v.data.routineEntries.push(v.data.routineEntries[0])),
    file((v) => { v.data.exerciseLogs[0].exerciseId = 'missing'; }),
    file((v) => { v.data.exercises[0].photoId = null; }),
    file((v) => { v.data.photos[0].blob.base64 = '/9j/Bw=='; }),
    file((v) => { v.data.exercises[0].thumbnail.base64 = '%%%%'; })
  ]) await assert.rejects(validateBackup(bad, inspect), { code: 'invalid' });
  assert.equal(await db.exercises.count(), 1);
  assert.equal(await db.photos.count(), 1);
});

test('oversized compressed raster headers are rejected before a native image decoder is needed', async () => {
  const jpegHeader = Uint8Array.of(0xff, 0xd8, 0xff, 0xc0, 0, 8, 8, 0x7f, 0xff, 0x7f, 0xff, 1);
  const webpHeader = new Uint8Array(30);
  webpHeader.set(new TextEncoder().encode('RIFF----WEBPVP8X'));
  webpHeader[25] = 64;
  await assert.rejects(inspectStoredImage(new Blob([jpegHeader], { type: 'image/jpeg' })), { reason: 'dimensions' });
  await assert.rejects(inspectStoredImage(new Blob([webpHeader], { type: 'image/webp' })), { reason: 'dimensions' });
});

test('rejects a correction draft that cannot save against its linked log', async (t) => {
  const { db, routines, backup } = setup(t);
  const exerciseId = await seed(routines, db);
  const logger = createLoggerRepository(db);
  const session = await logger.read({ ...key, exerciseId });
  await logger.persistDraft({ ...session.draft, rows: [{ weightText: '15', repsText: '8' }] }, session.draftRevision);
  const bytes = await (await encodeBackup((await backup.read()).data)).text();
  assert.equal((await validateBackup(new Blob([bytes]), inspect)).data.drafts.length, 2);
  for (const changed of [{ unit: 'lb' }, { plannedSets: 2 }]) {
    const bad = JSON.parse(bytes);
    Object.assign(bad.data.drafts.find((draft: { localDate: string }) => draft.localDate === key.localDate), changed);
    await assert.rejects(validateBackup(new Blob([JSON.stringify(bad)]), inspect), { code: 'invalid' });
  }
  assert.equal((await logger.read({ ...key, exerciseId })).draft.rows[0].weightText, '15');
});

test('rejects unreferenced photo bytes but keeps records from removed assignments', async (t) => {
  const { db, routines, backup } = setup(t);
  const id = await seed(routines, db);
  await routines.remove(1, id);
  const bytes = await (await encodeBackup((await backup.read()).data)).text();
  const detached = await validateBackup(new Blob([bytes]), inspect);
  assert.equal(detached.data.routineEntries.length, 0);
  assert.equal(detached.data.drafts.length, 1);
  assert.equal(detached.data.exerciseLogs.length, 1);
  const copy = JSON.parse(bytes);
  copy.data.exercises = [];
  copy.data.drafts = [];
  copy.data.exerciseLogs = [];
  await assert.rejects(validateBackup(new Blob([JSON.stringify(copy)]), inspect), { code: 'invalid' });
  assert.equal(await db.photos.count(), 1);
});

test('a failure after clearing stores rolls back all data and does not advance generation', async (t) => {
  const source = setup(t), target = setup(t);
  await seed(source.routines, source.db);
  await seed(target.routines, target.db);
  const at = new Date('2026-12-29T20:00:00.000Z');
  const state = await target.db.appState.get('main');
  const before = await target.backup.read();
  const raw = async () => (await encodeBackup((await target.backup.read()).data, at)).text();
  const original = await raw();
  const incoming = await validateBackup(await encodeBackup((await source.backup.read()).data), inspect);
  const fail = () => { throw new Error('quota'); };
  target.db.exerciseLogs.hook('creating', fail);
  try { await assert.rejects(target.backup.replace(incoming, before.generation), /quota/); }
  finally { target.db.exerciseLogs.hook('creating').unsubscribe(fail); }
  assert.equal(await raw(), original);
  assert.deepEqual(await target.db.appState.get('main'), state);
});

test('replacement rejects a preview whose current counts changed', async (t) => {
  const { db, routines, backup } = setup(t);
  await seed(routines, db);
  const prior = await backup.preview();
  const file = await validateBackup(await encodeBackup((await backup.read()).data), inspect);
  const newId = await routines.create(2, { ...details, nickname: 'Added after preview' }, targets);
  await assert.rejects(backup.replace(file, prior.generation, prior.counts), { name: 'GenerationChanged' });
  assert.ok(await db.exercises.get(newId));
  assert.equal((await backup.preview()).generation, prior.generation);
});

test('restoring the same IDs rejects stale routine, logger, timer and restore writers across connections', async (t) => {
  const { db, routines, backup } = setup(t);
  const id = await seed(routines, db);
  const another = createDatabase(db.name);
  try {
    const prior = await backup.read();
    const staleLogger = createLoggerRepository(another, prior.generation);
    const staleRoutine = createRoutineRepository(another, prior.generation);
    const slot = await staleLogger.read({ ...key, exerciseId: id });
    const file = await validateBackup(await encodeBackup(prior.data), inspect);
    await backup.replace(file, prior.generation);
    const before = await backup.preview();
    const generationError = { name: 'GenerationChanged' };
    await assert.rejects(staleLogger.commit(slot.draft, slot.draftRevision, slot.baseline), generationError);
    await assert.rejects(staleRoutine.remove(1, id), generationError);
    await assert.rejects(staleRoutine.create(1, details, targets), generationError);
    await assert.rejects(createRestRepository(another).setKeepAwake(false, prior.generation), generationError);
    await assert.rejects(createRestRepository(another).start(60, 100, prior.generation), generationError);
    await assert.rejects(createBackupRepository(another).replace(file, prior.generation), generationError);
    assert.deepEqual(await backup.preview(), before);
    assert.equal((await db.appState.get('main'))?.timer, null);
  } finally { another.close(); }
});
