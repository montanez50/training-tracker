import 'fake-indexeddb/auto';
import assert from 'node:assert/strict';
import test from 'node:test';
import { createDatabase } from '../../src/lib/db/schema.ts';
import { createLoggerRepository } from '../../src/lib/db/logger.ts';
import { createRestRepository } from '../../src/lib/db/rest.ts';
import { createRoutineRepository } from '../../src/lib/db/routines.ts';
import { createRestClock, type RestView } from '../../src/lib/features/rest/clock.ts';
import { createWakeController, type WakeStatus } from '../../src/lib/features/rest/wake.ts';

const settle = () => new Promise<void>((resolve) => setImmediate(resolve));

test('one deadline and wake preference survive reopening, stop clears, and one connection claims completion', async (t) => {
  const db = createDatabase(`rest-${crypto.randomUUID()}`);
  const other = createDatabase(db.name);
  t.after(async () => { other.close(); await db.delete(); });
  const repo = createRestRepository(db), second = createRestRepository(other);
  assert.equal(await repo.read(), undefined);
  const [first] = await Promise.all([repo.start(60, 100), second.setKeepAwake(true)]);
  assert.equal(first.deadlineAt, 60_100);
  const generation = (await second.read())?.dataGeneration;
  assert.equal((await second.read())?.keepAwake, true);
  const secondTimer = await second.start(90, 150);
  assert.equal((await repo.read())?.timer?.id, secondTimer.id);
  assert.equal(secondTimer.deadlineAt, 90_150);
  assert.equal(await repo.finish(first.id, 200_000), false);
  assert.equal(await repo.finish(secondTimer.id, 90_149), false);
  const claims = await Promise.all([repo.finish(secondTimer.id, 90_150), second.finish(secondTimer.id, 90_150)]);
  assert.equal(claims.filter(Boolean).length, 1);
  assert.equal((await second.read())?.timer?.finishedAt, 90_150);
  assert.equal((await second.read())?.dataGeneration, generation);
  await second.stop(secondTimer.id);
  db.close();
  await db.open();
  assert.equal((await repo.read())?.timer, null);
  assert.equal((await repo.read())?.keepAwake, true);
});

test('stale stop cannot clear a newer preset and simultaneous state writes retain both fields', async (t) => {
  const db = createDatabase(`rest-${crypto.randomUUID()}`);
  t.after(() => db.delete());
  const repo = createRestRepository(db);
  const first = await repo.start(60, 10);
  const next = await repo.start(120, 20);
  assert.equal(next.deadlineAt, 120_020);
  assert.equal(await repo.stop(first.id), false);
  assert.equal((await repo.read())?.timer?.id, next.id);
});

test('foreground ticks follow the deadline and buzz only once; reopening or resuming expired never buzzes', async () => {
  let now = 1000, visible = true, buzzes = 0, callback: (() => void) | null = null, view: RestView | undefined;
  let claimed = new Set<string>();
  const clock = createRestClock({
    now: () => now, visible: () => visible,
    schedule(fn) { callback = fn; return () => { callback = null; }; },
    view: (next) => { view = next; },
    finish: async (id) => { if (claimed.has(id)) return false; claimed.add(id); return true; },
    vibrate: () => { buzzes++; }, error: () => assert.fail('timer should not fail')
  });
  const timer = (id: string, deadlineAt: number) => ({ id, durationSeconds: 60 as const, deadlineAt, finishedAt: null });
  const scheduled = () => callback;
  const tick = () => { const fn = scheduled(); assert.ok(fn); fn(); };
  clock.setTimer(timer('foreground', 61_000));
  assert.deepEqual(view, { phase: 'running', seconds: 60 });
  now = 58_001;
  tick();
  assert.deepEqual(view, { phase: 'running', seconds: 3 });
  now = 62_501; // The foreground event loop stalled for more than a second.
  tick();
  await settle();
  assert.deepEqual(view, { phase: 'finished', seconds: 0 });
  assert.equal(buzzes, 1);
  clock.setTimer(timer('foreground', 61_000));
  await settle();
  assert.equal(buzzes, 1);
  clock.setTimer(timer('background', 121_000));
  const obsoleteTick = scheduled();
  visible = false;
  clock.visibilityChanged();
  assert.equal(callback, null);
  now = 121_030; visible = true;
  clock.visibilityChanged();
  obsoleteTick?.();
  await settle();
  assert.deepEqual(view, { phase: 'finished', seconds: 0 });
  assert.equal(buzzes, 1);
  clock.setTimer(timer('already expired at reopen', 120_000));
  await settle();
  assert.equal(buzzes, 1);
  clock.destroy();
});

function sentinel() {
  const events = new EventTarget();
  let released = false;
  return {
    get released() { return released; },
    async release() { released = true; events.dispatchEvent(new Event('release')); },
    addEventListener: events.addEventListener.bind(events)
  };
}

test('an obsolete canceled callback cannot consume the foreground tick scheduled after return', async () => {
  let now = 0, visible = true, pending: (() => void) | undefined, claims = 0, buzzes = 0;
  const scheduled = () => pending;
  const clock = createRestClock({
    now: () => now, visible: () => visible,
    schedule(fn) { pending = fn; return () => { pending = undefined; }; },
    view() {}, finish: async () => { claims++; return true; },
    vibrate: () => { buzzes++; }, error: (cause) => assert.fail(String(cause))
  });
  clock.setTimer({ id: 'rest', deadlineAt: 60_000, durationSeconds: 60, finishedAt: null });
  const obsolete = scheduled();
  assert.ok(obsolete);
  visible = false; clock.visibilityChanged();
  now = 59_900; visible = true; clock.visibilityChanged();
  const fresh = scheduled();
  assert.ok(fresh);
  now = 60_001;
  obsolete();
  assert.equal(claims, 0);
  assert.equal(scheduled(), fresh);
  fresh();
  await settle();
  assert.equal(claims, 1);
  assert.equal(buzzes, 1);
  clock.destroy();
});

test('Wake Lock exposes unavailable, held and released states and retries on foreground return', async () => {
  let state: WakeStatus | undefined;
  const unavailable = createWakeController({ visible: () => true, status: (next) => { state = next; } });
  unavailable.setEnabled(true);
  assert.equal(state, 'unsupported');
  let current = sentinel(), visible = true, requests = 0;
  const wake = createWakeController({
    visible: () => visible, request: async () => { requests++; return current; }, status: (next) => { state = next; }
  });
  wake.setEnabled(true);
  await settle();
  assert.equal(state, 'held');
  await current.release();
  assert.equal(state, 'released');
  assert.equal(requests, 1);
  visible = false; wake.visibilityChanged();
  current = sentinel();
  visible = true; wake.visibilityChanged();
  await settle();
  assert.equal(requests, 2);
  assert.equal(state, 'held');
  wake.setEnabled(false);
  await settle();
  assert.equal(state, 'off');
  assert.equal(current.released, true);
});

test('a late Wake Lock after disabling is released and a denial is visible without blocking the app', async () => {
  let state: WakeStatus | undefined;
  let complete!: (lock: ReturnType<typeof sentinel>) => void;
  const lock = sentinel();
  const wake = createWakeController({
    visible: () => true, request: () => new Promise((resolve) => { complete = resolve; }),
    status: (next) => { state = next; }
  });
  wake.setEnabled(true);
  await settle();
  assert.equal(state, 'pending');
  wake.setEnabled(false);
  complete(lock);
  await settle();
  assert.equal(state, 'off');
  assert.equal(lock.released, true);
  const denied = createWakeController({
    visible: () => true, request: async () => { throw new Error('Denied'); }, status: (next) => { state = next; }
  });
  denied.setEnabled(true);
  await settle();
  assert.equal(state, 'denied');
});

test('an in-flight Wake Lock and rest start do not change a concurrently saved workout', async (t) => {
  const db = createDatabase(`rest-logger-${crypto.randomUUID()}`);
  t.after(() => db.delete());
  const rest = createRestRepository(db);
  const logger = createLoggerRepository(db);
  const exerciseId = await createRoutineRepository(db).create(2,
    { nickname: 'Probe', setupNotes: '', unit: 'kg', stepMilli: 1000 }, { targetSets: 1, targetReps: 5 });
  let status: WakeStatus | undefined;
  let deny!: (cause: Error) => void;
  const wake = createWakeController({
    visible: () => true, status: (next) => { status = next; },
    request: () => new Promise((_, reject) => { deny = reject; })
  });
  wake.setEnabled(true);
  const session = await logger.read({ localDate: '2026-12-29', routineWeekday: 2, exerciseId });
  const [saved, timer] = await Promise.all([
    logger.commit({ ...session.draft, rows: [{ weightText: '0', repsText: '5' }] }, null, null),
    rest.start(90, 1000)
  ]);
  assert.equal(status, 'pending');
  deny(new Error('Denied'));
  await settle();
  assert.equal(status, 'denied');
  assert.deepEqual((await logger.read(session.draft)).log?.sets, [{ unit: 'kg', weightMilli: 0, reps: 5 }]);
  assert.equal(saved.plannedSets, 1);
  assert.equal((await rest.read())?.timer?.id, timer.id);
  wake.destroy();
});
