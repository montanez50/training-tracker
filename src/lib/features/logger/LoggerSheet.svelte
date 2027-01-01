<script lang="ts">
  import { onMount, tick } from 'svelte';
  import { LoggerConflict, type LoggerRepository, type LoggerSession } from '$lib/db/logger';
  import type { Draft } from '$lib/domain/types';
  import { compareTopSets, topSet } from '$lib/domain/progress';
  import { applyToAll, collectSets, emptySetRow, isBlankSetRow, parseWeight } from '$lib/domain/sets';
  import { exerciseLabel } from '$lib/features/routine/labels';
  import RecentSessions from './RecentSessions.svelte';
  import SetControls from './SetControls.svelte';
  import { describeDate, describeSet } from './labels';

  let { session, repository, origin, today, close }: {
    session: LoggerSession; repository: LoggerRepository; origin?: DOMRect; today: string; close(message?: string): void;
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
  type Confirmation = 'partial' | 'discard' | 'replace';
  let confirm = $state<Confirmation | null>(null);
  let warning: HTMLParagraphElement | undefined = $state();
  let confirmOpener: HTMLElement | undefined;
  let undo = $state<{ rows: Draft['rows']; series: number } | null>(null);
  let undoButton: HTMLButtonElement | undefined = $state();
  let timer: ReturnType<typeof setTimeout>;
  let revision: LoggerSession['draftRevision'] = null;
  let pending: Promise<boolean> | null = null;
  let needsDiscard = $derived(edited > 0 || session.draftRevision !== null);
  const draftSaved = $derived(edited > 0 && persisted === edited && !persistenceError);
  const copiedRows = $derived(applyToAll(rows, activeSeries));
  const canCopy = $derived(copiedRows !== null && copiedRows.some((row, index) => row !== rows[index]));
  const replacedRows = $derived(applyToAll(rows, activeSeries, 'replace'));
  const replacementCount = $derived(replacedRows?.filter((row, index) => row !== rows[index]).length ?? 0);
  const replacementLabel = $derived(`${replacementCount} ${replacementCount === 1 ? 'serie' : 'series'}`);
  const marked = $derived(collectSets(rows, session.draft.unit));
  const current = $derived(topSet(marked.sets));
  const previous = $derived(session.baseline?.topSet ?? null);
  const comparison = $derived(compareTopSets(current, previous));
  const changeLabel = $derived(comparison === 'up' ? 'Sube' : comparison === 'down' ? 'Baja' :
    comparison === 'same' ? 'Igual' : '');
  const setupNotes = $derived(session.exercise.setupNotes);
  const inlineSetup = $derived(Boolean(setupNotes && setupNotes.length <= 12 && !/[\r\n]/.test(setupNotes)));

  function beforeUnload(event: BeforeUnloadEvent) {
    if (edited !== persisted || busy) event.preventDefault();
  }

  async function requestConfirm(action: Confirmation, opener: HTMLElement) {
    opener.closest('details')?.removeAttribute('open');
    confirmOpener = opener;
    confirm = action;
    error = '';
    await tick();
    warning?.focus();
  }

  async function cancelConfirm() {
    if (busy) return;
    const opener = confirmOpener;
    confirm = null;
    confirmOpener = undefined;
    error = '';
    await tick();
    opener?.closest('details')?.setAttribute('open', '');
    opener?.focus();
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

  function update(next: Draft['rows'], undoSeries?: number) {
    undo = undoSeries === undefined ? null : { rows: $state.snapshot(rows), series: undoSeries };
    rows = next;
    edited++;
    error = '';
    confirm = null;
    confirmOpener = undefined;
    clearTimeout(timer);
    timer = setTimeout(() => { void flush(); }, 150);
  }

  function change(index: number, value: Draft['rows'][number]) {
    if (rows[index].weightText === value.weightText && rows[index].repsText === value.repsText) return;
    update(rows.map((row, at) => at === index ? value : row));
  }

  function summarize(row: Draft['rows'][number]) {
    const { sets, invalidRows } = collectSets([row], session.draft.unit);
    return sets[0] ? describeSet(sets[0]) : invalidRows.length ? 'Incompleta' : 'Sin registrar';
  }

  async function focusSeries(index: number, field: 'weight' | 'reps' = 'weight') {
    activeSeries = index;
    await tick();
    dialog.querySelector<HTMLElement>(`#set-${field}-${index}`)?.focus();
  }

  function addSeries() {
    update([...rows, emptySetRow()]);
    void focusSeries(rows.length - 1);
  }

  function removeSeries(index: number) {
    const hasData = !isBlankSetRow(rows[index]);
    if (rows.length === 1 && !hasData) {
      void focusSeries(0);
      return;
    }
    update(rows.length === 1 ? [emptySetRow()] : rows.filter((_, at) => at !== index), hasData ? index : undefined);
    void focusSeries(Math.min(index, rows.length - 1));
  }

  async function replaceSeries() {
    if (!replacedRows || !replacementCount) return;
    update(replacedRows, activeSeries);
    await tick();
    undoButton?.focus();
  }

  async function undoSeriesEdit() {
    if (!undo) return;
    const { rows: previousRows, series } = undo;
    update(previousRows);
    activeSeries = series;
    await tick();
    dialog.querySelector<HTMLElement>(`[aria-controls="series-editor-${series}"]`)?.focus();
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

  async function save(allowPartial = false, opener?: HTMLElement) {
    if (busy) return;
    showInvalid = true;
    error = '';
    if (marked.invalidRows.length) {
      const index = marked.invalidRows[0];
      await focusSeries(index, parseWeight(rows[index].weightText) === null ? 'weight' : 'reps');
      return;
    }
    if (marked.sets.length === 0) {
      error = 'Registra al menos una serie. Si no usaste peso, introduce 0.';
      return;
    }
    if (marked.sets.length < session.draft.plannedSets && !allowPartial && opener) {
      await requestConfirm('partial', opener);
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

<dialog bind:this={dialog} aria-labelledby="logger-title" class="work-sheet logger"
  oncancel={(event) => { event.preventDefault(); if (confirm) void cancelConfirm(); else void closeWithDraft(); }}>
  <header class="sheet-header screen-heading" inert={confirm !== null}>
    <div>
      <h2 id="logger-title" tabindex="-1" class="display-title condensed-title">
        {#if session.log}Corregir sesión{:else}Registrar<span class="sr-only"> series</span>{/if}
      </h2>
      <p class={session.draft.localDate === today ? 'sr-only' : 'mt-1 text-supporting text-muted-ink'}>
        <time datetime={session.draft.localDate}>{describeDate(session.draft.localDate)}</time>
      </p>
    </div>
    <button type="button" class="control quiet" disabled={busy} onclick={closeWithDraft}>Cerrar</button>
  </header>
  <div class="sheet-body logger-body" inert={confirm !== null}>
    <section class="machine">
      {#if photoUrl}
        <img bind:this={machinePhoto} class="machine-photo rounded-control bg-ink" src={photoUrl} alt="Foto completa de la máquina" />
      {:else}
        <div class="photo-placeholder rounded-control bg-ink text-supporting text-muted-ink">Sin foto</div>
      {/if}
      <div class="min-w-0">
        <h3 class="machine-title font-display">{exerciseLabel(session.exercise)}</h3>
        {#if inlineSetup}
          <p class="text-supporting text-muted-ink">{setupNotes}</p>
        {:else if setupNotes}
          <details class="machine-notes">
            <summary class="control quiet text-supporting" aria-label="Notas de la máquina">
              Notas<span class="notes-suffix"> de la máquina</span>
            </summary>
            <p class="mt-2 whitespace-pre-wrap text-supporting text-muted-ink">{setupNotes}</p>
          </details>
        {/if}
      </div>
    </section>

    <fieldset disabled={busy} class="grid min-w-0 gap-2">
      <legend class="series-legend">
        <span>Series</span>
        <span class="text-supporting font-semibold text-muted-ink">Objetivo: {session.draft.plannedSets} × {session.targetReps}</span>
      </legend>
      {#if session.draft.plannedSets > 50 && rows.length < session.draft.plannedSets}
        <p class="text-supporting text-muted-ink">Puedes añadir más series hasta alcanzar tu objetivo.</p>
      {/if}
      {#each rows as row, index}
        <section class={['series', activeSeries === index && 'series-active']}>
          <div class="series-heading">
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
            {#if activeSeries === index}
              <div class="series-tools">
                <button type="button" class="control quiet copy-series text-supporting" disabled={!canCopy}
                  onclick={() => { if (copiedRows && canCopy) update(copiedRows); }}
                  aria-label={`Copiar a todas las series los valores de la serie ${index + 1}`}>Copiar a todas</button>
                <details class="series-options">
                  <summary aria-label={`Opciones de la serie ${index + 1}`}>
                    <svg width="18" height="18" viewBox="0 0 18 18" fill="currentColor" aria-hidden="true">
                      <circle cx="4" cy="9" r="1.3"/><circle cx="9" cy="9" r="1.3"/><circle cx="14" cy="9" r="1.3"/>
                    </svg>
                  </summary>
                  <div class="series-menu">
                    <button type="button" class="control quiet text-supporting" disabled={replacementCount === 0}
                      onclick={(event) => requestConfirm('replace', event.currentTarget)}>
                      Reemplazar {replacementCount ? replacementLabel : 'series'}
                    </button>
                    <button type="button" class="control quiet text-supporting" aria-label={`Quitar la serie ${index + 1}`}
                      onclick={(event) => { event.currentTarget.closest('details')?.removeAttribute('open'); removeSeries(index); }}>Quitar esta serie</button>
                  </div>
                </details>
              </div>
            {/if}
          </div>
          <div id={`series-editor-${index}`} hidden={activeSeries !== index}>
            {#if activeSeries === index}
              <SetControls {row} {index} unit={session.draft.unit} stepMilli={session.exercise.stepMilli}
                targetReps={session.targetReps} invalid={showInvalid && marked.invalidRows.includes(index)}
                change={(value) => change(index, value)} />
            {/if}
          </div>
        </section>
      {/each}
    </fieldset>

    <div class="series-actions">
      <button type="button" class="control quiet text-supporting add-series" aria-label="Añadir serie"
        disabled={busy} onclick={addSeries}>+ Serie</button>
    </div>

    {#if previous}
      <p class="best-set text-supporting text-muted-ink">
        Mejor anterior: {describeSet(previous)}
        {#if session.baselineDate} · <time datetime={session.baselineDate}>{describeDate(session.baselineDate)}</time>{/if}
        {#if changeLabel}
          · <span class={comparison === 'up' ? 'text-progress-up' : comparison === 'down' ? 'text-progress-down' : 'text-progress-same'}>{changeLabel}</span>
        {/if}
      </p>
    {/if}
    {#if session.recent.length}<RecentSessions sessions={session.recent} />{/if}
  </div>
  <footer class="sheet-footer grid gap-2">
    {#if error}<p role="alert" class="text-supporting text-danger">{error}</p>{/if}
    {#if persistenceError}
      <p role="alert" class="text-supporting text-danger">{persistenceError}</p>
      {#if !confirm}
        <button class="control secondary" type="button" disabled={busy} onclick={() => { clearTimeout(timer); close(); }}>
          Cerrar sin guardar estos cambios
        </button>
      {/if}
    {/if}
    {#if confirm === 'partial'}
      <p bind:this={warning} tabindex="-1" class="text-supporting">Se guardarán solo las series completas.</p>
      <button type="button" class="control primary sheet-save" disabled={busy} onclick={() => save(true)}>
        {busy ? 'Guardando…' : `Completar con ${marked.sets.length} de ${session.draft.plannedSets} series`}
      </button>
      <button type="button" class="control secondary" disabled={busy} onclick={cancelConfirm}>Seguir editando</button>
    {:else if confirm === 'discard'}
      <p bind:this={warning} tabindex="-1" class="text-supporting">Se perderán los cambios del borrador, no las series ya guardadas.</p>
      <button type="button" class="control secondary text-danger" disabled={busy} onclick={discard}>Confirmar descarte</button>
      <button type="button" class="control secondary" disabled={busy} onclick={cancelConfirm}>Conservar borrador</button>
    {:else if confirm === 'replace'}
      <p bind:this={warning} tabindex="-1" class="text-supporting">
        {replacementCount === 1 ? 'Se reemplazarán los valores de 1 serie.' : `Se reemplazarán los valores de ${replacementLabel}.`}
      </p>
      <button type="button" class="control secondary text-danger" onclick={replaceSeries}>Confirmar reemplazo</button>
      <button type="button" class="control secondary" onclick={cancelConfirm}>Seguir editando</button>
    {/if}
    <div class="session-actions" hidden={confirm !== null}>
      <div class="draft-actions">
        <span role="status" class="text-supporting text-muted-ink">{draftSaved ? 'Borrador guardado' : ''}</span>
        {#if undo}
          <button bind:this={undoButton} type="button" class="control quiet undo text-supporting" disabled={busy}
            onclick={undoSeriesEdit}>Deshacer</button>
        {/if}
        {#if needsDiscard}
          <button type="button" class="control quiet text-supporting" disabled={busy}
            onclick={(event) => requestConfirm('discard', event.currentTarget)}>Descartar borrador</button>
        {/if}
      </div>
      <button type="button" class="control primary sheet-save" disabled={busy} onclick={(event) => save(false, event.currentTarget)}>
        {busy ? 'Guardando…' : session.log ? 'Guardar corrección' : 'Guardar y completar'}
      </button>
    </div>
  </footer>
</dialog>

<style>
  .logger-body { display: flex; flex-direction: column; gap: 8px; }
  .logger-body > * { flex: none; }
  .logger .sheet-header .control { min-height: 48px; min-width: 48px; }
  .logger .secondary { border-color: var(--color-outline-raised); }
  .machine {
    display: grid; gap: 12px; grid-template-columns: min(112px, 36%) minmax(0, 1fr);
    align-items: center; min-height: 104px; padding-bottom: 8px;
  }
  .machine-title {
    font-size: 1.625rem; line-height: 1.13; font-weight: 900; letter-spacing: -.04em;
    inline-size: 116%; transform: scaleX(.86); transform-origin: left;
  }
  .machine-photo { width: 100%; max-height: 104px; object-fit: contain; }
  .photo-placeholder { min-height: 80px; display: grid; place-items: center; padding: 4px; text-align: center; }
  .series { min-inline-size: 0; }
  .series-active { background: var(--color-raised); border-radius: var(--radius-panel); }
  .series-active .series-heading {
    display: grid; grid-template-columns: minmax(0, 1fr) minmax(48px, 1fr) 48px; align-items: center;
  }
  .series-active .series-summary { display: flex; gap: 6px; padding-inline: 12px 4px; }
  .series-tools { display: contents; }
  .copy-series {
    color: var(--color-ice); padding-inline: 6px; min-height: 48px; min-width: 48px; line-height: 1.15;
  }
  .series-legend {
    display: flex; flex-wrap: wrap; justify-content: space-between; align-items: baseline;
    width: 100%; gap: 4px 12px; margin-bottom: 8px; font-weight: 800;
  }
  .series-legend > span:first-child { font-size: 1.125rem; }
  .series-summary {
    display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr) 1rem; align-items: center;
    gap: .5rem; padding: .5rem .75rem; width: 100%; min-height: 48px; text-align: start;
    border-radius: var(--radius-control); cursor: pointer;
  }
  .series-value { text-align: end; }
  .series-chevron { grid-column: 3; inline-size: 1rem; block-size: 1rem; color: var(--color-muted-ink); }
  .series-active .series-chevron { flex: 0 0 16px; }
  .series-actions { display: flex; align-items: flex-start; justify-content: space-between; gap: 8px; }
  .series-options { position: relative; }
  .series-options > summary {
    display: grid; place-items: center; width: 48px; min-height: 48px; cursor: pointer;
    list-style: none; color: var(--color-muted-ink);
  }
  .series-options > summary::-webkit-details-marker { display: none; }
  .series-menu {
    display: grid; position: absolute; inset-inline-end: 4px; z-index: 1;
    width: max-content; max-width: min(15rem, 68vw); padding: 4px;
    background: var(--color-ink); border: 1px solid var(--color-rule); border-radius: var(--radius-sheet);
  }
  .series-menu button { justify-content: flex-start; text-align: start; }
  .add-series { color: var(--color-ice); padding-inline: 12px; }
  .best-set { padding-inline: 12px; }
  .machine-notes > summary {
    display: list-item; min-height: 48px; min-width: 48px; padding-inline: 0;
    line-height: 1.2; align-content: center; cursor: pointer;
  }
  .machine-notes > p { max-height: min(22dvh, 10rem); overflow: auto; }
  .session-actions { display: grid; }
  .session-actions[hidden] { display: none; }
  .draft-actions { display: flex; align-items: center; flex-wrap: wrap; gap: 0 8px; }
  .draft-actions .control { min-height: 48px; padding-inline: 4px; }
  .draft-actions .control:last-child { margin-inline-start: auto; }
  .undo { color: var(--color-ice); }
  @media (max-width: 380px) {
    .machine { grid-template-columns: min(88px, 30%) minmax(0, 1fr); gap: 8px; min-height: auto; padding-bottom: 8px; }
    .machine-title { font-size: 1.125rem; }
    .series-summary { padding: 6px 12px; }
  }
  @media (max-width: 380px) and (max-height: 640px) {
    .logger .sheet-header .display-title { font-size: 1.25rem; }
    .logger-body { padding-block-start: 8px; }
    .machine { grid-template-columns: 48px minmax(0, 1fr); padding-bottom: 0; }
    .photo-placeholder { min-height: 48px; }
    .machine-notes > summary { line-height: 1.05; }
    .notes-suffix { display: none; }
    .series-legend { margin-bottom: 4px; line-height: 1.1; }
    .series-legend > span:first-child {
      position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%);
    }
    .series-summary { line-height: 1.1; }
    .series-active .series-summary span { overflow-wrap: normal; }
    .logger .sheet-save { min-width: 0; }
  }
</style>
