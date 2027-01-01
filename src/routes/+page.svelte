<script lang="ts">
  import { browser } from '$app/environment';
  import { liveQuery } from 'dexie';
  import { getContext, onMount, tick } from 'svelte';
  import { createDatabase } from '$lib/db/schema';
  import { generationContext, initialGeneration } from '$lib/db/generation';
  import { createRoutineRepository, type RoutineRow } from '$lib/db/routines';
  import { createLoggerRepository, type LoggerKey, type LoggerSession } from '$lib/db/logger';
  import { localDay } from '$lib/domain/workout-date';
  import type { Exercise, ExerciseDetails, Targets, Weekday } from '$lib/domain/types';
  import type { PreparedPhoto } from '$lib/domain/photos';
  import ExerciseEditor from '$lib/features/routine/ExerciseEditor.svelte';
  import ExerciseRow from '$lib/features/routine/ExerciseRow.svelte';
  import { exerciseLabel } from '$lib/features/routine/labels';
  import LoggerSheet from '$lib/features/logger/LoggerSheet.svelte';
  import { describeDate } from '$lib/features/logger/labels';

  const weekdays = [
    { value: 1, short: 'Lun', name: 'Lunes' }, { value: 2, short: 'Mar', name: 'Martes' },
    { value: 3, short: 'Mié', name: 'Miércoles' }, { value: 4, short: 'Jue', name: 'Jueves' },
    { value: 5, short: 'Vie', name: 'Viernes' }, { value: 6, short: 'Sáb', name: 'Sábado' },
    { value: 7, short: 'Dom', name: 'Domingo' }
  ] as const;
  const dateFormat = new Intl.DateTimeFormat('es', { weekday: 'long', day: 'numeric', month: 'long' });
  const initialDay = localDay(new Date());
  let today = $state(initialDay);
  let selected = $state<Weekday>(initialDay.weekday);
  let rows = $state<RoutineRow[]>([]);
  let library = $state<Exercise[]>([]);
  let loaded = $state(false);
  let failed = $state(false);
  let retry = $state(0);
  let feedback = $state('');
  let editor = $state<{ mode: 'create' | 'assign' | 'edit'; existing: RoutineRow | null } | null>(null);
  let loggerSession = $state<LoggerSession | null>(null);
  let loggerOpening = $state(false);
  let loggerOrigin = $state<DOMRect | undefined>();
  let loggerError = $state('');
  let pastDrafts = $state<{ key: LoggerKey; exercise: Exercise }[]>([]);
  let trigger: HTMLElement | null = null;

  const db = browser ? createDatabase() : null;
  const generation = getContext<() => string>(generationContext)?.() ?? initialGeneration;
  const routines = db && createRoutineRepository(db, generation);
  const logger = db && createLoggerRepository(db, generation);
  const choices = $derived(library.filter((exercise) => !rows.some((row) => row.exercise.id === exercise.id)));
  const dayName = $derived(weekdays[selected - 1].name);
  const nextExerciseId = $derived(rows.find((row) => !row.completed)?.exercise.id);

  $effect(() => {
    const weekday = selected;
    const date = today.date;
    void retry;
    if (!routines) return;
    loaded = false;
    failed = false;
    const subscription = liveQuery(async () => {
      const [entries, exercises] = await Promise.all([routines.readDay(weekday, date), routines.listExercises()]);
      return { entries, exercises };
    }).subscribe({
      next: ({ entries, exercises }) => {
        rows = entries;
        library = exercises;
        loaded = true;
      },
      error: () => { failed = true; }
    });
    return () => subscription.unsubscribe();
  });

  $effect(() => {
    if (!logger) return;
    const date = today.date;
    const subscription = liveQuery(() => logger.olderDrafts(date)).subscribe({
      next: (drafts) => { pastDrafts = drafts; },
      error: () => { loggerError = 'No se pudieron consultar los borradores anteriores.'; }
    });
    return () => subscription.unsubscribe();
  });

  onMount(() => {
    let timeout: ReturnType<typeof setTimeout>;
    const refreshDate = () => {
      clearTimeout(timeout);
      const now = new Date();
      const next = localDay(now);
      if (next.date !== today.date) {
        if (!editor && selected === today.weekday) selected = next.weekday;
        today = next;
      }
      const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
      timeout = setTimeout(refreshDate, Math.min(60_000, +midnight - +now));
    };
    refreshDate();
    document.addEventListener('visibilitychange', refreshDate);
    window.addEventListener('pageshow', refreshDate);
    document.querySelector('[aria-pressed="true"]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    return () => {
      clearTimeout(timeout);
      document.removeEventListener('visibilitychange', refreshDate);
      window.removeEventListener('pageshow', refreshDate);
      db?.close();
    };
  });

  function open(mode: 'create' | 'assign' | 'edit', existing: RoutineRow | null = null) {
    trigger = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    feedback = '';
    editor = { mode, existing };
  }

  async function openLogger(key: LoggerKey, origin?: DOMRect) {
    if (!logger || loggerOpening || editor || loggerSession) return;
    trigger = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    loggerOpening = true;
    loggerError = '';
    feedback = '';
    loggerOrigin = origin;
    try {
      loggerSession = await logger.read(key);
    } catch {
      loggerError = 'No se pudo abrir el registro. Vuelve a intentarlo desde la rutina.';
    } finally {
      loggerOpening = false;
    }
  }

  async function closeLogger(message = '') {
    loggerSession = null;
    feedback = message;
    await restoreFocus();
  }

  async function restoreFocus() {
    await tick();
    if (trigger?.isConnected && !(trigger instanceof HTMLButtonElement && trigger.disabled)) trigger.focus();
    else document.getElementById('add-exercise')?.focus();
  }

  async function close(message = '') {
    editor = null;
    feedback = message;
    await restoreFocus();
  }

  async function save(input: { exerciseId: string; details: ExerciseDetails; targets: Targets; photo?: PreparedPhoto }) {
    if (!routines || !editor) throw new Error('Routine editor unavailable');
    if (editor.mode === 'create') await routines.create(selected, input.details, input.targets, input.photo);
    else if (editor.mode === 'assign') {
      const created = await routines.assign(selected, input.exerciseId, input.targets);
      if (!created) {
        await close('El ejercicio ya estaba añadido a este día con esos objetivos.');
        return;
      }
    }
    else if (editor.existing) {
      const { id, photoId, crop } = editor.existing.exercise;
      await routines.update(selected, id, input.details, input.targets, input.photo
        ? { image: input.photo, expected: { photoId, crop } } : undefined);
    }
    await close('Rutina guardada.');
  }

  async function remove() {
    if (!routines || !editor?.existing) throw new Error('Routine entry unavailable');
    trigger = null;
    await routines.remove(selected, editor.existing.exercise.id);
    await close('Ejercicio quitado de este día.');
  }
</script>

<svelte:head><title>Rutina · Registro de entrenamiento</title></svelte:head>

<header class="screen-heading routine-header">
  <h1 class="condensed-title">Rutina</h1>
  <nav aria-label="Navegación principal"><a class="control quiet" href="/settings">Ajustes</a></nav>
  <p class="text-supporting font-semibold text-muted-ink">
    <span class="sr-only">Fecha de entrenamiento: </span>
    <time datetime={today.date}>{dateFormat.format(new Date(`${today.date}T12:00:00`))}</time>
  </p>
</header>

<section aria-labelledby="routine-heading">
  <div class="day-switcher" role="group" aria-label="Día de la rutina">
    {#each weekdays as day (day.value)}
      <button class="control quiet day" type="button" aria-label={day.name}
        aria-pressed={selected === day.value} disabled={Boolean(editor) || loggerOpening}
        onclick={() => { selected = day.value; feedback = ''; }}>
        {day.short}
      </button>
    {/each}
  </div>

  <div class="exercise-heading flex flex-wrap items-center justify-between gap-2">
    <div>
      <h2 id="routine-heading" class="font-display text-exercise font-extrabold">Ejercicios</h2>
      {#if selected !== today.weekday}<p class="text-supporting text-muted-ink">Rutina del {dayName.toLowerCase()}</p>{/if}
    </div>
    {#if loaded && !failed}
      <button id="add-exercise" class="control quiet add-exercise" type="button" aria-label="Añadir ejercicio"
        disabled={Boolean(editor) || loggerOpening} onclick={() => open('create')}>+ Añadir</button>
    {/if}
  </div>

  <p class="text-supporting text-muted-ink" role="status">{feedback}</p>
  {#if loggerOpening}<p class="text-supporting text-muted-ink" role="status">Abriendo registro…</p>{/if}
  {#if loggerError}<p class="text-supporting text-danger" role="alert">{loggerError}</p>{/if}
  {#if failed}
    <p role="alert" class="mb-2 text-danger">No se pudo abrir la rutina. Comprueba que el navegador permita guardar datos en este dispositivo.</p>
    <button class="control secondary" type="button" onclick={() => { retry++; }}>Volver a intentar</button>
  {:else if !loaded}
    <p role="status" class="text-muted-ink">Cargando rutina…</p>
  {:else if rows.length === 0 && !editor}
    <div class="surface-panel p-4">
      <p class="font-semibold">No hay ejercicios en esta rutina</p>
      <p class="mt-1 text-supporting text-muted-ink">Añade un ejercicio o reutiliza uno de otro día.</p>
    </div>
  {/if}

  {#if editor}
    <ExerciseEditor mode={editor.mode} existing={editor.existing} {choices} {save} {remove}
      loadPhoto={(id) => db?.photos.get(id) ?? Promise.resolve(undefined)} cancel={() => void close()} />
  {/if}
  {#if loaded && !failed && rows.length}
    <ul aria-label={`Ejercicios del ${dayName.toLowerCase()}`} class="grid gap-2">
      {#each rows as row (row.exercise.id)}
        <ExerciseRow {row} next={row.exercise.id === nextExerciseId} disabled={Boolean(editor) || loggerOpening}
          log={(origin) => void openLogger({ localDate: today.date, routineWeekday: selected, exerciseId: row.exercise.id }, origin)} />
      {/each}
    </ul>
  {/if}
  {#if loaded && !failed && (rows.length || choices.length)}
    <details class="routine-options compact-disclosure text-supporting text-muted-ink">
      <summary>
        <span><svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
          <circle cx="3" cy="8" r="1.25"/><circle cx="8" cy="8" r="1.25"/><circle cx="13" cy="8" r="1.25"/>
        </svg>Editar rutina</span>
      </summary>
      <ul>
        {#if choices.length}
          <li><button class="control quiet" type="button" disabled={Boolean(editor) || loggerOpening}
            onclick={() => open('assign')}>Elegir existente</button></li>
        {/if}
        {#each rows as row (row.exercise.id)}
          <li><button class="control quiet" type="button" disabled={Boolean(editor) || loggerOpening}
            onclick={() => open('edit', row)}>Editar {exerciseLabel(row.exercise)}</button></li>
        {/each}
      </ul>
    </details>
  {/if}
</section>

{#if pastDrafts.length}
  <details class="mt-4 rounded-sheet border border-outline bg-slate-sheet px-3">
    <summary class="min-h-12 cursor-pointer py-3 font-semibold">Borradores de otras fechas ({pastDrafts.length})</summary>
    <ul class="grid gap-2 pb-3">
      {#each pastDrafts as draft (`${draft.key.localDate}/${draft.key.routineWeekday}/${draft.key.exerciseId}`)}
        <li>
          <button type="button" class="control secondary text-start" disabled={Boolean(editor) || loggerOpening}
            onclick={() => void openLogger(draft.key)}>
            {exerciseLabel(draft.exercise)} · {describeDate(draft.key.localDate)} · {weekdays[draft.key.routineWeekday - 1].name}
          </button>
        </li>
      {/each}
    </ul>
  </details>
{/if}

{#if loggerSession && logger}
  <LoggerSheet session={loggerSession} repository={logger} origin={loggerOrigin} today={today.date}
    close={(message) => void closeLogger(message)} />
{/if}

<style>
  .routine-header { padding-block: 8px 12px; }
  .routine-header time { display: inline-block; }
  .routine-header time::first-letter { text-transform: uppercase; }
  .routine-options ul { padding: 0 6px; }
  .routine-options li { overflow-wrap: anywhere; }
  .exercise-heading { margin-block: 12px 4px; }
  .add-exercise { color: var(--color-ice); padding-inline: 6px; }
  .day-switcher {
    display: flex; gap: 2px; overflow-x: auto; margin: 0 -0.25rem;
    padding: 6px 4px 10px; scrollbar-width: thin;
    border-bottom: 1px solid var(--color-rule);
  }
  .day { flex: 1 0 48px; min-width: 48px; padding-inline: 4px; }
  .day[aria-pressed="true"] { background: var(--color-ice); color: var(--color-ink); border-color: var(--color-ice); }
</style>
