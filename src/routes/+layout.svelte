<script lang="ts">
  import '../app.css';
  import { page } from '$app/state';
  import { onMount, setContext } from 'svelte';
  import { liveQuery } from 'dexie';
  import { createDatabase } from '$lib/db/schema';
  import { generationContext, initialGeneration } from '$lib/db/generation';
  import { createRestRepository, type RestDuration, type RestTimer } from '$lib/db/rest';
  import { createRestClock, type RestView } from '$lib/features/rest/clock';
  import { createWakeController, type WakeStatus } from '$lib/features/rest/wake';
  import RestBar from '$lib/features/rest/RestBar.svelte';
  import WakeControl from '$lib/features/rest/WakeControl.svelte';
  import { initPwa } from '$lib/pwa/registration';

  let { children } = $props();
  let offlineReady = $state(false);
  let updateAvailable = $state(false);
  let registrationFailed = $state(false);
  let update: (() => Promise<void>) | undefined;
  let repo: ReturnType<typeof createRestRepository> | undefined;
  let ready = $state(false);
  let timerBusy = $state(false);
  let wakeBusy = $state(false);
  let restError = $state('');
  let wakeError = $state('');
  let timer = $state<RestTimer | null>(null);
  let view = $state<RestView>({ phase: 'idle', seconds: 0 });
  let keepAwake = $state(false);
  let wakeState = $state<WakeStatus>('off');
  let dataGeneration = $state(initialGeneration);
  let dataReady = $state(false);
  let dataReplaced = $state(false);
  setContext(generationContext, () => dataGeneration);

  onMount(() => {
    const db = createDatabase();
    const storage = createRestRepository(db);
    repo = storage;
    let leaving = false;
    const visible = () => !leaving && document.visibilityState === 'visible';
    const clock = createRestClock({
      now: () => Date.now(), visible,
      schedule(callback, delay) {
        const timeout = window.setTimeout(callback, delay);
        return () => window.clearTimeout(timeout);
      },
      view: (next) => { view = next; },
      finish: storage.finish,
      vibrate: () => { if (typeof navigator.vibrate === 'function') navigator.vibrate(200); },
      error: () => { restError = 'No se pudo guardar el fin del descanso.'; }
    });
    const wake = createWakeController({
      visible,
      request: typeof navigator.wakeLock?.request === 'function' ? () => navigator.wakeLock.request('screen') : undefined,
      status: (next) => { wakeState = next; }
    });
    const subscription = liveQuery(storage.read).subscribe({
      next: (state) => {
        const generation = state?.dataGeneration ?? initialGeneration;
        if (dataReady && generation !== dataGeneration) dataReplaced = true;
        dataGeneration = generation;
        dataReady = true;
        timer = state?.timer ?? null;
        keepAwake = state?.keepAwake ?? false;
        clock.setTimer(state?.timer ?? null);
        wake.setEnabled(keepAwake);
        ready = true;
      },
      error: () => {
        restError = 'No se pudieron cargar los controles de descanso.';
        ready = false;
        dataReady = true;
      }
    });
    function sync() { clock.visibilityChanged(); wake.visibilityChanged(); }
    function leave() { leaving = true; sync(); }
    function returnToPage() { leaving = false; sync(); }
    document.addEventListener('visibilitychange', sync);
    window.addEventListener('pagehide', leave);
    window.addEventListener('pageshow', returnToPage);
    return () => {
      subscription.unsubscribe();
      clock.destroy();
      wake.destroy();
      document.removeEventListener('visibilitychange', sync);
      window.removeEventListener('pagehide', leave);
      window.removeEventListener('pageshow', returnToPage);
      db.close();
    };
  });

  async function changeTimer(duration?: RestDuration) {
    if (!repo || timerBusy) return;
    timerBusy = true;
    restError = '';
    try {
      if (duration) await repo.start(duration, undefined, dataGeneration);
      else if (timer) await repo.stop(timer.id);
    } catch {
      restError = 'No se pudo cambiar el temporizador. Inténtalo de nuevo.';
    } finally {
      timerBusy = false;
    }
  }

  async function toggleWake() {
    if (!repo || wakeBusy) return;
    wakeBusy = true;
    wakeError = '';
    try { await repo.setKeepAwake(!keepAwake, dataGeneration); }
    catch { wakeError = 'No se pudo guardar el ajuste de pantalla.'; }
    finally { wakeBusy = false; }
  }

  onMount(() => {
    if (!import.meta.env.PROD) return;
    void initPwa({
      ready: () => { offlineReady = true; },
      waiting: () => { updateAvailable = true; },
      error: () => { registrationFailed = true; }
    }).then((activate) => { update = activate; }).catch(() => { registrationFailed = true; });
  });
</script>

<svelte:head>
  <title>Registro de entrenamiento</title>
  {#if import.meta.env.PROD}<link rel="manifest" href="/manifest.webmanifest" />{/if}
</svelte:head>

<a class="skip-link" href="#main-content">Ir al contenido</a>
<div class={['shell flex min-h-dvh flex-col', page.route.id === '/reports' && 'reports-shell']}>
  <main id="main-content" tabindex="-1" class="grow">
    {#if dataReplaced}
      <aside class="notice" aria-label="Datos locales">
        <p role="status">Se reemplazaron los datos locales. La vista se actualizó con la copia restaurada.</p>
        <button type="button" class="control secondary" onclick={() => { dataReplaced = false; }}>Entendido</button>
      </aside>
    {/if}
    {#if dataReady}
      {#key dataGeneration}{@render children()}{/key}
    {/if}
  </main>
  {#if updateAvailable}
    <aside class="notice" aria-label="Actualización">
      <p>Hay una versión nueva. Guarda tus cambios antes de recargar.</p>
      <button class="control secondary" onclick={() => void update?.().catch(() => { registrationFailed = true; })}>
        Actualizar ahora
      </button>
    </aside>
  {/if}
  {#if page.route.id !== '/reports'}
  <div class="screen-utilities">
    <div class="offline-status text-supporting text-muted-ink" role="status">
      {#if registrationFailed}
        <p>No se pudo preparar el modo sin conexión. Vuelve a cargar cuando tengas conexión.</p>
      {:else if offlineReady}
        <p>Disponible sin conexión</p>
      {/if}
    </div>
    <WakeControl enabled={keepAwake} state={wakeState} disabled={!ready || wakeBusy} toggle={() => void toggleWake()} />
  </div>
  {#if wakeError}<p class="text-supporting text-danger" role="alert">{wakeError}</p>{/if}
  <RestBar {view} disabled={!ready || timerBusy} error={restError}
    start={(duration) => void changeTimer(duration)} stop={() => void changeTimer()} />
  {/if}
</div>

<style>
  .reports-shell { padding: 0; }
  .screen-utilities {
    display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between;
    gap: 0 8px; margin-top: 12px; overflow-wrap: anywhere;
  }
</style>
