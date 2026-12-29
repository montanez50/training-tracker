<script lang="ts">
  import { onMount } from 'svelte';
  import { LoggerConflict, type LoggerRepository, type LoggerSession } from '$lib/db/logger';
  import type { Draft } from '$lib/domain/types';
  import { compareTopSets, topSet } from '$lib/domain/progress';
  import { applyToAll, collectSets, emptySetRow } from '$lib/domain/sets';
  import { exerciseLabel } from '$lib/features/routine/labels';
  import RecentSessions from './RecentSessions.svelte';
  import SetControls from './SetControls.svelte';
  import { describeDate, describeSet } from './labels';

  let { session, repository, close }: {
    session: LoggerSession; repository: LoggerRepository; close(message?: string): void;
  } = $props();
  let dialog: HTMLDialogElement;
  let rows = $state<Draft['rows']>([]);
  let photoUrl = $state<string | null>(null);
  let error = $state('');
  let persistenceError = $state('');
  let busy = $state(false);
  let edited = $state(0);
  let persisted = $state(0);
  let showInvalid = $state(false);
  let confirm = $state<'partial' | 'discard' | null>(null);
  let timer: ReturnType<typeof setTimeout>;
  let revision: LoggerSession['draftRevision'] = null;
  let pending: Promise<boolean> | null = null;
  let needsDiscard = $derived(edited > 0 || session.draftRevision !== null);
  const marked = $derived(collectSets(rows, session.draft.unit));
  const current = $derived(topSet(marked.sets));
  const previous = $derived(session.baseline?.topSet ?? null);
  const comparison = $derived(compareTopSets(current, previous));

  function beforeUnload(event: BeforeUnloadEvent) {
    if (edited !== persisted || busy) event.preventDefault();
  }

  onMount(() => {
    rows = session.draft.rows.map((row) => ({ ...row }));
    revision = session.draftRevision;
    const url = session.photo ? URL.createObjectURL(session.photo) : null;
    photoUrl = url;
    dialog.showModal();
    dialog.querySelector('h2')?.focus();
    window.addEventListener('beforeunload', beforeUnload);
    return () => {
      clearTimeout(timer);
      if (url) URL.revokeObjectURL(url);
      dialog?.close();
      window.removeEventListener('beforeunload', beforeUnload);
    };
  });

  function currentDraft(): Draft {
    return { ...session.draft, rows: $state.snapshot(rows) };
  }

  function report(cause: unknown, generic: string) {
    return cause instanceof LoggerConflict
      ? 'Esta sesión cambió en otra pestaña o rutina. Cierra y vuelve a abrir el registro para ver los cambios.'
      : generic;
  }

  function flush() {
    clearTimeout(timer);
    if (!pending) {
      pending = (async () => {
        try {
          while (edited !== persisted) {
            const version = edited;
            revision = await repository.persistDraft(currentDraft(), revision);
            persisted = version;
          }
          persistenceError = '';
          return true;
        } catch (cause) {
          persistenceError = report(cause, 'No se pudo guardar el borrador en el dispositivo. Tus cambios siguen en pantalla.');
          return false;
        }
      })().finally(() => { pending = null; });
    }
    return pending;
  }

  function update(next: Draft['rows']) {
    rows = next;
    edited++;
    error = '';
    confirm = null;
    clearTimeout(timer);
    timer = setTimeout(() => { void flush(); }, 150);
  }

  function change(index: number, value: Draft['rows'][number]) {
    update(rows.map((row, at) => at === index ? value : row));
  }

  function apply(index: number) {
    const next = applyToAll(rows, index);
    if (next) update(next);
    else {
      showInvalid = true;
      error = `Introduce el peso y las repeticiones de la serie ${index + 1} antes de aplicar sus valores.`;
    }
  }

  async function closeWithDraft() {
    if (busy) return;
    busy = true;
    try { if (await flush()) close(needsDiscard ? 'Borrador conservado.' : undefined); }
    finally { busy = false; }
  }

  async function discard() {
    if (busy) return;
    busy = true;
    clearTimeout(timer);
    try {
      if (pending) await pending;
      await repository.discardDraft(session.draft, revision);
      close('Borrador descartado.');
    } catch (cause) {
      error = report(cause, 'No se pudo descartar el borrador. Inténtalo de nuevo.');
    } finally {
      busy = false;
    }
  }

  async function save(allowPartial = false) {
    if (busy) return;
    showInvalid = true;
    error = '';
    if (marked.invalidRows.length) {
      error = 'Completa o quita las series que tienen datos incompletos o no válidos.';
      dialog.querySelector<HTMLElement>(`#set-weight-${marked.invalidRows[0]}`)?.focus();
      return;
    }
    if (marked.sets.length === 0) {
      error = 'Registra al menos una serie. Si no usaste peso, introduce 0.';
      return;
    }
    if (marked.sets.length < session.draft.plannedSets && !allowPartial) {
      confirm = 'partial';
      return;
    }
    busy = true;
    try {
      if (!await flush()) return;
      await repository.commit(currentDraft(), revision, session.baseline, allowPartial);
      close(session.log ? 'Sesión corregida.' : 'Sesión guardada y completada.');
    } catch (cause) {
      error = report(cause, 'No se pudo guardar la sesión. El borrador se conserva; inténtalo de nuevo.');
    } finally {
      busy = false;
    }
  }
</script>

<dialog bind:this={dialog} aria-labelledby="logger-title" class="logger rounded-t-panel bg-raised shadow-panel"
  oncancel={(event) => { event.preventDefault(); void closeWithDraft(); }}>
  <header class="logger-header items-start gap-2 border-b border-outline-raised p-4">
    <div>
      <h2 id="logger-title" tabindex="-1" class="text-heading font-bold">
        {session.log ? 'Corregir sesión' : 'Registrar series'}
      </h2>
      <p class="mt-1 text-supporting text-muted-ink">
        Fecha de entrenamiento: <time datetime={session.draft.localDate}>{describeDate(session.draft.localDate)}</time>
      </p>
    </div>
    <button type="button" class="control secondary" disabled={busy} onclick={closeWithDraft}>Cerrar</button>
  </header>
  <div class="logger-body grid gap-4 p-4">
    <section class="machine">
      {#if photoUrl}
        <img class="machine-photo rounded-control bg-ink" src={photoUrl} alt="Foto completa de la máquina" />
      {:else}
        <div class="photo-placeholder rounded-control bg-ink text-supporting text-muted-ink">Sin foto</div>
      {/if}
      <div class="min-w-0">
        <h3 class="break-words text-exercise font-semibold">{exerciseLabel(session.exercise)}</h3>
        {#if session.exercise.setupNotes}<p class="break-words text-muted-ink">{session.exercise.setupNotes}</p>{/if}
      </div>
    </section>

    <section class="rounded-sheet border border-outline-raised p-3" aria-label="Comparación de la mejor serie">
      <h3 class="font-semibold">Mejor serie frente a la sesión anterior</h3>
      {#if comparison === 'first'}
        <p class="text-supporting text-muted-ink">Primera sesión · Sin comparación</p>
      {:else if comparison === 'pending'}
        <p class="text-supporting text-muted-ink">Registra una serie para comparar.</p>
      {:else if comparison === 'incomparable'}
        <p class="text-supporting text-muted-ink">Sin comparación · unidades distintas</p>
      {:else}
        <p class={comparison === 'up' ? 'text-progress-up' : comparison === 'down' ? 'text-progress-down' : 'text-progress-same'}>
          {comparison === 'up' ? 'Sube' : comparison === 'down' ? 'Baja' : 'Igual'}
          {#if current && previous && current.weightMilli !== previous.weightMilli}
            · {comparison === 'up' ? 'mejor serie más pesada' : 'mejor serie más ligera'}
          {:else if current && previous && current.reps !== previous.reps}
            · {current.reps > previous.reps ? '+' : ''}{current.reps - previous.reps} rep.
          {/if}
        </p>
      {/if}
      {#if previous}<p class="text-supporting text-muted-ink">Anterior: {describeSet(previous)}</p>{/if}
      {#if current}<p class="text-supporting">Ahora: {describeSet(current)}</p>{/if}
    </section>

    <fieldset disabled={busy} class="grid min-w-0 gap-3">
      <legend class="mb-2 font-semibold">Series · objetivo: {session.draft.plannedSets}</legend>
      {#if session.draft.plannedSets > 50 && rows.length < session.draft.plannedSets}
        <p class="text-supporting text-muted-ink">Puedes añadir más series hasta alcanzar tu objetivo.</p>
      {/if}
      {#each rows as row, index}
        <SetControls {row} {index} unit={session.draft.unit} stepMilli={session.exercise.stepMilli}
          targetReps={session.targetReps} invalid={showInvalid && marked.invalidRows.includes(index)}
          change={(value) => change(index, value)} apply={() => apply(index)}
          remove={() => update(rows.length === 1 ? [emptySetRow()] : rows.filter((_, at) => at !== index))} />
      {/each}
      <button type="button" class="control secondary justify-self-start" onclick={() => update([...rows, emptySetRow()])}>Añadir serie</button>
    </fieldset>
    <RecentSessions sessions={session.recent} />
  </div>
  <footer class="logger-footer grid gap-2 border-t border-outline-raised">
    {#if error}<p role="alert" class="text-supporting text-danger">{error}</p>{/if}
    {#if persistenceError}
      <p role="alert" class="text-supporting text-danger">{persistenceError}</p>
      <button class="control secondary" type="button" disabled={busy} onclick={() => { clearTimeout(timer); close(); }}>
        Cerrar sin guardar estos cambios
      </button>
    {/if}
    {#if confirm === 'partial'}
      <p class="text-supporting">Se guardarán solo las series completas.</p>
      <button type="button" class="control primary save-action" disabled={busy} onclick={() => save(true)}>
        {busy ? 'Guardando…' : `Completar con ${marked.sets.length} de ${session.draft.plannedSets} series`}
      </button>
      <button type="button" class="control secondary" disabled={busy} onclick={() => { confirm = null; }}>Seguir editando</button>
    {:else if confirm === 'discard'}
      <p class="text-supporting">Se perderán los cambios del borrador, no las series ya guardadas.</p>
      <button type="button" class="control secondary text-danger" disabled={busy} onclick={discard}>Confirmar descarte</button>
      <button type="button" class="control secondary" disabled={busy} onclick={() => { confirm = null; }}>Conservar borrador</button>
    {:else}
      <button type="button" class="control primary save-action" disabled={busy} onclick={() => save()}>
        {busy ? 'Guardando…' : session.log ? 'Guardar corrección' : 'Guardar y completar'}
      </button>
      {#if needsDiscard}
        <button type="button" class="control text-supporting text-muted-ink" disabled={busy}
          onclick={() => { confirm = 'discard'; error = ''; }}>Descartar borrador</button>
      {/if}
    {/if}
  </footer>
</dialog>

<style>
  .logger {
    position: fixed; inset: auto 0 0; margin: 0 auto; width: min(100%, 40rem); color: var(--color-paper);
    max-width: 100%; max-height: 94dvh; border: 1px solid var(--color-outline-raised); overflow: hidden;
  }
  .logger[open] { display: flex; flex-direction: column; }
  .logger::backdrop { background: #0000009c; }
  .logger-header { display: grid; grid-template-columns: minmax(0, 1fr) auto; }
  .logger-body { overflow: auto; overscroll-behavior: contain; min-height: 0; }
  .logger-footer { padding: 0.75rem 1rem max(0.75rem, env(safe-area-inset-bottom)); }
  .logger header, .logger-footer { flex-shrink: 0; }
  .logger .secondary { border-color: var(--color-outline-raised); }
  .save-action { min-height: 3.5rem; }
  .machine { display: grid; gap: 0.75rem; grid-template-columns: minmax(6rem, 2fr) minmax(0, 3fr); align-items: center; }
  .machine-photo { width: 100%; max-height: min(24dvh, 12rem); object-fit: contain; }
  .photo-placeholder { min-height: 5rem; display: grid; place-items: center; }
  @media (max-height: 26rem) {
    .logger-footer { max-height: 40dvh; overflow: auto; }
  }
</style>
