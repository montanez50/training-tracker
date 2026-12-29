import type { RestTimer } from '../../db/rest.ts';

export type RestView = { phase: 'idle' | 'running' | 'finished'; seconds: number };

type ClockPort = {
  now(): number;
  visible(): boolean;
  schedule(callback: () => void, delayMs: number): () => void;
  view(next: RestView): void;
  finish(id: string, now: number): Promise<boolean>;
  vibrate(): void;
  error(cause: unknown): void;
};

export function createRestClock(port: ClockPort) {
  let timer: RestTimer | null = null;
  let cancelTick: (() => void) | null = null;
  let attempted: string | null = null;
  let epoch = 0;
  let disposed = false;

  function stopTick() {
    cancelTick?.();
    cancelTick = null;
  }

  function display(fromTick: boolean) {
    stopTick();
    if (disposed) return;
    if (!timer) {
      port.view({ phase: 'idle', seconds: 0 });
      return;
    }
    const now = port.now();
    const remaining = timer.deadlineAt - now;
    const seconds = Math.max(0, Math.ceil(remaining / 1000));
    const finished = timer.finishedAt !== null || remaining <= 0;
    port.view({ phase: finished ? 'finished' : 'running', seconds: finished ? 0 : seconds });
    if (!port.visible() || timer.finishedAt !== null) return;

    if (!finished) {
      // Align to the next visible second; elapsed time is always computed from the deadline.
      const transition = epoch;
      cancelTick = port.schedule(() => {
        if (transition === epoch) display(true);
      }, remaining % 1000 || 1000);
      return;
    }

    const { id } = timer;
    if (attempted === id) return;
    attempted = id;
    const transition = epoch;
    // Only a tick from the uninterrupted foreground may request vibration; loading or resuming never does.
    void port.finish(id, now).then((claimed) => {
      if (claimed && fromTick && !disposed && transition === epoch && timer?.id === id && port.visible()) {
        try { port.vibrate(); } catch { /* Vibration is optional. */ }
      }
    }).catch((cause) => {
      if (!disposed && timer?.id === id) {
        attempted = null;
        port.error(cause);
      }
    });
  }

  return {
    setTimer(next: RestTimer | null) {
      if (timer?.id === next?.id && timer?.finishedAt === next?.finishedAt && timer?.deadlineAt === next?.deadlineAt) return;
      if (next?.id !== timer?.id) { attempted = null; epoch++; }
      timer = next;
      display(false);
    },
    visibilityChanged() { epoch++; display(false); },
    destroy() { disposed = true; stopTick(); }
  };
}
