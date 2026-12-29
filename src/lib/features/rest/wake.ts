export type WakeStatus = 'off' | 'unsupported' | 'paused' | 'pending' | 'held' | 'released' | 'denied';

type ScreenLock = {
  readonly released: boolean;
  release(): Promise<void>;
  addEventListener(type: 'release', listener: () => void, options: { once: boolean }): void;
};

type WakePort = {
  visible(): boolean;
  request?: () => Promise<ScreenLock>;
  status(value: WakeStatus): void;
};

export function createWakeController(port: WakePort) {
  let enabled = false;
  let disposed = false;
  let epoch = 0;
  let pending = false;
  let held: ScreenLock | null = null;

  function release(lock: ScreenLock) {
    void lock.release().catch(() => { /* Device may have already revoked this lock. */ });
  }

  function drop() {
    const lock = held;
    held = null;
    if (lock) release(lock);
  }

  function reconcile() {
    if (disposed) return;
    if (!enabled) { drop(); port.status('off'); return; }
    if (!port.request) { port.status('unsupported'); return; }
    if (!port.visible()) { drop(); port.status('paused'); return; }
    if (held && !held.released) { port.status('held'); return; }
    if (pending) { port.status('pending'); return; }

    const token = epoch;
    const active = () => !disposed && enabled && token === epoch && port.visible();
    const request = port.request;
    pending = true;
    port.status('pending');
    void Promise.resolve().then(() => active() ? request() : null).then((lock) => {
      if (!lock) return;
      if (!active()) { release(lock); return; }
      held = lock;
      lock.addEventListener('release', () => {
        if (held !== lock) return;
        held = null;
        port.status('released');
      }, { once: true });
      if (lock.released) held = null;
      port.status(held ? 'held' : 'released');
    }).catch(() => {
      if (active()) port.status('denied');
    }).finally(() => {
      pending = false;
      if (token !== epoch) reconcile();
    });
  }

  return {
    setEnabled(value: boolean) {
      if (enabled === value) return;
      enabled = value;
      epoch++;
      reconcile();
    },
    visibilityChanged() { epoch++; reconcile(); },
    destroy() { disposed = true; epoch++; drop(); }
  };
}
