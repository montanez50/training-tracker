<script lang="ts">
  import { onMount, tick } from 'svelte';
  import { LoggerConflict, type LoggerRepository, type LoggerSession } from '$lib/db/logger';
  import type { Draft } from '$lib/domain/types';
  import { compareTopSets, topSet } from '$lib/domain/progress';
  import { applyToAll, collectSets, emptySetRow } from '$lib/domain/sets';
  import { exerciseLabel } from '$lib/features/routine/labels';
  import RecentSessions from './RecentSessions.svelte';
  import SetControls from './SetControls.svelte';
  import { describeDate, describeSet } from './labels';

  let { session, repository, origin, close }: {
    session: LoggerSession; repository: LoggerRepository; origin?: DOMRect; close(message?: string): void;
  } = $props();
  let dialog: HTMLDialogElement;
  let rows = $state<Draft['rows']>([]);
  let photoUrl = $state<string | null>(null);
  let machinePhoto = $state<HTMLImageElement>();
  let activeSeries = $state(0);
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
  const setupNotes = $derived(session.exercise.setupNotes);
  const inlineSetup = $derived(Boolean(setupNotes && setupNotes.length <= 12 && !/[\r\n]/.test(setupNotes)));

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
    const source = origin;
    let photoMotion: Animation | undefined;
    let closed = false;
    if (source && url && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      void tick().then(() => {
        if (closed || !machinePhoto?.animate) return;
        const target = machinePhoto.getBoundingClientRect();
        const x = Math.max(-28, Math.min(28, source.left - target.left));
        const y = Math.max(-28, Math.min(36, source.top - target.top));
        photoMotion = machinePhoto.animate([
          { transform: `translate(${x}px, ${y}px) scale(.93)`, opacity: .66 },
          { transform: 'none', opacity: 1 }
        ], { duration: 260, easing: 'cubic-bezier(.2,.75,.2,1)' });
      });
    }
    window.addEventListener('beforeunload', beforeUnload);
    return () => {
      closed = true;
      photoMotion?.cancel();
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

  function summarize(row: Draft['rows'][number]) {
    const { sets, invalidRows } = collectSets([row], session.draft.unit);
    return sets[0] ? describeSet(sets[0]) : invalidRows.length ? 'Incompleta' : 'Sin registrar';
  }

  async function focusSeries(index: number) {
    activeSeries = index;
    await tick();
    dialog.querySelector<HTMLElement>(`#set-weight-${index}`)?.focus();
  }

  function addSeries() {
    update([...rows, emptySetRow()]);
    void focusSeries(rows.length - 1);
  }

  function removeSeries(index: number) {
    update(rows.length === 1 ? [emptySetRow()] : rows.filter((_, at) => at !== index));
    void focusSeries(Math.min(index, rows.length - 1));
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
      await focusSeries(marked.invalidRows[0]);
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
  <header class="logger-header items-start gap-2 border-b border-outline-raised px-4 py-3">
    <div>
      <h2 id="logger-title" tabindex="-1" class="display-title">
        {#if session.log}Corregir sesión{:else}Registrar<span class="sr-only"> series</span>{/if}
      </h2>
      <p class="mt-1 text-supporting text-muted-ink">
        <time datetime={session.draft.localDate}>{describeDate(session.draft.localDate)}</time>
      </p>
    </div>
    <button type="button" class="control quiet" disabled={busy} onclick={closeWithDraft}>Cerrar</button>
  </header>
  <div class="logger-body grid gap-3 p-4">
    <section class="machine">
      {#if photoUrl}
        <img bind:this={machinePhoto} class="machine-photo rounded-control bg-ink" src={photoUrl} alt="Foto completa de la máquina" />
      {:else}
        <div class="photo-placeholder rounded-control bg-ink text-supporting text-muted-ink">Sin foto</div>
      {/if}
      <div class="min-w-0">
        <h3 class="font-display text-exercise font-bold">{exerciseLabel(session.exercise)}</h3>
        {#if inlineSetup}
          <p class="text-supporting text-muted-ink">{setupNotes}</p>
        {/if}
        {#if previous}<p class="text-supporting text-ice">Mejor anterior: {describeSet(previous)}</p>{/if}
      </div>
    </section>

    <fieldset disabled={busy} class="grid min-w-0 gap-2">
      <legend class="mb-2 font-display font-bold">Series <span class="text-supporting font-normal text-muted-ink">· objetivo: {session.draft.plannedSets}</span></legend>
      {#if session.draft.plannedSets > 50 && rows.length < session.draft.plannedSets}
        <p class="text-supporting text-muted-ink">Puedes añadir más series hasta alcanzar tu objetivo.</p>
      {/if}
      {#each rows as row, index}
        <section class={['series', activeSeries === index && 'surface-panel']}>
          <button type="button" class="series-summary" aria-expanded={activeSeries === index}
            aria-controls={`series-editor-${index}`} aria-label={`Serie ${index + 1}, ${summarize(row)}`}
            onclick={() => { activeSeries = activeSeries === index ? -1 : index; }}>
            <span class="font-semibold">Serie {index + 1}</span>
            {#if activeSeries !== index}<span class="series-value text-supporting text-muted-ink">{summarize(row)}</span>{/if}
            <svg class="series-chevron" aria-hidden="true" viewBox="0 0 16 16" fill="none"
              stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <path d={activeSeries === index ? 'm4 10 4-4 4 4' : 'm4 6 4 4 4-4'} />
            </svg>
          </button>
          <div id={`series-editor-${index}`} hidden={activeSeries !== index}>
            {#if activeSeries === index}
              <SetControls {row} {index} unit={session.draft.unit} stepMilli={session.exercise.stepMilli}
                targetReps={session.targetReps} invalid={showInvalid && marked.invalidRows.includes(index)}
                change={(value) => change(index, value)} apply={() => apply(index)} remove={() => removeSeries(index)} />
            {/if}
          </div>
        </section>
      {/each}
      <button type="button" class="control quiet justify-self-start" onclick={addSeries}>Añadir serie</button>
    </fieldset>

    {#if setupNotes && !inlineSetup}
      <details class="comparison">
        <summary class="control quiet text-supporting">Notas de la máquina</summary>
        <p class="mt-2 whitespace-pre-wrap text-supporting text-muted-ink">{setupNotes}</p>
      </details>
    {/if}

    <section class="comparison grid gap-1" aria-label="Comparación de la mejor serie">
      <h3 class="text-supporting font-semibold">Mejor serie frente a la sesión anterior</h3>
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
    <RecentSessions sessions={session.recent} />
    {#if needsDiscard && confirm !== 'discard'}
      <button type="button" class="control quiet justify-self-start" disabled={busy}
        onclick={() => { confirm = 'discard'; error = ''; }}>Descartar borrador</button>
    {/if}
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
    {/if}
  </footer>
</dialog>

<style>
  .logger {
    position: fixed; inset: auto 0 0; margin: 0 auto; width: min(100%, 40rem); color: var(--color-paper);
    max-width: 100%; max-height: 94dvh; border: 1px solid var(--color-outline-raised); overflow: hidden;
    background: linear-gradient(160deg, var(--color-raised), var(--color-slate-sheet)); overflow-wrap: anywhere;
  }
  .logger[open] { display: flex; flex-direction: column; animation: sheet-in var(--panel-duration) var(--motion-out); }
  @keyframes sheet-in { from { transform: translateY(1.25rem); opacity: .72; } to { transform: none; opacity: 1; } }
  @media (prefers-reduced-motion: reduce) { .logger[open] { animation: none; } }
  .logger::backdrop { background: #0000009c; }
  .logger-header { display: grid; grid-template-columns: minmax(0, 1fr) auto; }
  .logger-body { overflow: auto; overscroll-behavior: contain; min-height: 0; }
  .logger-footer { padding: 0.75rem 1rem max(0.75rem, env(safe-area-inset-bottom)); background: var(--color-slate-sheet); }
  .logger header, .logger-footer { flex-shrink: 0; }
  .logger .secondary { border-color: var(--color-outline-raised); }
  .save-action { min-height: 56px; padding-block: 6px; line-height: 1.15; }
  .machine { display: grid; gap: 0.75rem; grid-template-columns: min(112px, 36%) minmax(0, 1fr); align-items: center; }
  .machine-photo { width: 100%; max-height: 104px; object-fit: contain; }
  .photo-placeholder { min-height: 80px; display: grid; place-items: center; padding: 4px; text-align: center; }
  .series { border-bottom: 1px solid var(--color-outline); min-inline-size: 0; }
  .series.surface-panel { border-color: var(--color-outline-raised); }
  .series-summary {
    display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr) 1rem; align-items: center;
    gap: .5rem; padding: .5rem .75rem; width: 100%; min-height: 48px; text-align: start;
    border-radius: var(--radius-control); cursor: pointer;
  }
  .series-value { text-align: end; }
  .series-chevron { grid-column: 3; inline-size: 1rem; block-size: 1rem; color: var(--color-muted-ink); }
  .comparison { padding: .75rem; border-block-start: 1px solid var(--color-outline); }
  summary.control { display: list-item; padding-inline: 0; text-align: start; cursor: pointer; }
  @media (max-width: 380px) {
    .logger-header, .logger-body, .logger-footer { padding-inline: 12px; }
    .logger-header { gap: 6px; padding-block: 8px; }
    .logger-header .control { padding-inline: 6px; }
    .logger-body { padding-block: 12px; gap: 12px; }
    .logger-footer { padding-block: 8px max(8px, env(safe-area-inset-bottom)); }
    .machine { grid-template-columns: min(88px, 30%) minmax(0, 1fr); gap: 8px; }
    .series-summary { padding: 6px 12px; }
  }
  @media (max-height: 26rem) {
    .logger-footer { max-height: 40dvh; overflow: auto; }
  }
</style>
