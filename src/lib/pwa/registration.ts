type PwaEvents = { ready(): void; waiting(): void; error(): void };

export async function initPwa(events: PwaEvents) {
  if (!('serviceWorker' in navigator)) {
    events.error();
    return;
  }
  const { registerSW } = await import('virtual:pwa-register');
  const activate = registerSW({
    immediate: true,
    onOfflineReady: () => { void navigator.serviceWorker.ready.then(events.ready); },
    onNeedRefresh: events.waiting,
    onRegisterError: events.error
  });
  if (navigator.serviceWorker.controller) events.ready();
  return () => activate(true);
}
