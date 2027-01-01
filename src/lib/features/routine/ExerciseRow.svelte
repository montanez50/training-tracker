<script lang="ts">
  import type { RoutineRow } from '$lib/db/routines';
  import { describeDate, describeSet } from '$lib/features/logger/labels';
  import { exerciseLabel } from './labels';

  let { row, activate, disabled, next = false, editing = false, resume, priorityPhoto }: {
    row: RoutineRow; activate(origin?: DOMRect): void; disabled: boolean; next?: boolean; editing?: boolean;
    resume: boolean; priorityPhoto: boolean;
  } = $props();
  let photo = $state<string | null>(null);
  let thumbnail = $state<HTMLImageElement>();
  let nearViewport = $state(false);
  const rowId = $props.id();
  const draftLabel = `${rowId}-draft`;

  $effect(() => {
    if (priorityPhoto || nearViewport || !thumbnail) return;
    if (typeof IntersectionObserver === 'undefined') {
      nearViewport = true;
      return;
    }
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) nearViewport = true;
    }, { rootMargin: '320px 0px' });
    observer.observe(thumbnail);
    return () => observer.disconnect();
  });

  $effect(() => {
    // Delay creating Blob URLs as well; native lazy loading alone can decode them offscreen.
    const blob = (priorityPhoto || nearViewport) && row.exercise.thumbnail;
    const url = blob ? URL.createObjectURL(blob) : null;
    photo = url;
    return () => { if (url) URL.revokeObjectURL(url); };
  });
</script>

<li class={['exercise-row', next && 'next']}>
  <button class="row-content" type="button" {disabled} onclick={() => activate(!editing && photo ? thumbnail?.getBoundingClientRect() : undefined)}
    aria-describedby={resume && !editing ? draftLabel : undefined}
    aria-label={`${editing ? 'Editar' : row.completed ? 'Revisar sesión de' : 'Registrar series de'} ${exerciseLabel(row.exercise)}`}>
    {#if row.exercise.thumbnail}
      <img bind:this={thumbnail} class="exercise-thumbnail rounded-control"
        loading={priorityPhoto ? 'eager' : 'lazy'} src={photo ?? undefined} alt="Foto de la máquina" width="96" height="80" />
    {:else}
      <span class="exercise-thumbnail grid place-items-center rounded-control bg-slate-sheet px-1 text-center text-supporting text-muted-ink">
        Sin foto
      </span>
    {/if}
    <span class="row-details">
      <span class="row-name block">{exerciseLabel(row.exercise)}</span>
      <span class="block text-supporting text-muted-ink">{row.entry.targetSets} series · {row.entry.targetReps} rep.</span>
      {#if row.recordedSet}
        <span class="block text-supporting text-muted-ink">Registrado: {describeSet(row.recordedSet)}</span>
      {:else if row.reference}
        <span class="row-result block text-supporting text-muted-ink">
          Referencia del <time datetime={row.reference.localDate}>{describeDate(row.reference.localDate)}</time>: {describeSet(row.reference.set)}
        </span>
      {:else if !row.completed}
        <span class="block text-supporting text-muted-ink">Sin sesiones previas</span>
      {/if}
      {#if row.completed}<span class="block text-supporting font-semibold text-progress-up">Hecho<span class="sr-only"> hoy</span></span>{/if}
      {#if resume && !editing}<span id={draftLabel} class="block text-supporting font-semibold text-ice">Continuar registro</span>{/if}
    </span>
    <svg class={editing ? 'row-icon text-ice' : row.completed ? 'row-icon text-progress-up' : 'row-icon text-muted-ink'} aria-hidden="true"
      viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
      {#if editing}
        <path d="M3 10.5 10.5 3 13 5.5 5.5 13H3zm6-6L11.5 7" />
      {:else}
        <path d={row.completed ? 'm3 8 3 3 7-7' : 'm6 3 5 5-5 5'} />
      {/if}
    </svg>
  </button>
</li>

<style>
  .exercise-row {
    border: 1px solid transparent; border-bottom-color: var(--color-rule); overflow-wrap: anywhere;
  }
  .exercise-row.next {
    border-color: var(--color-outline); border-radius: var(--radius-sheet);
    background: linear-gradient(115deg, var(--color-raised), var(--color-slate-sheet));
  }
  .row-content {
    display: flex; flex-wrap: wrap; align-items: center; gap: 0.875rem; inline-size: 100%; min-inline-size: 0;
    min-block-size: 3rem; padding: 0.625rem; text-align: start; cursor: pointer;
    border-radius: var(--radius-control); transition: background-color var(--press-duration) ease-out;
  }
  .row-content:active:not(:disabled) { background: var(--color-raised); }
  .row-content:disabled { cursor: not-allowed; opacity: 0.65; }
  .row-details { flex: 1 1 6rem; min-inline-size: 0; }
  .row-name {
    font-family: var(--font-display); font-size: 1.375rem; font-weight: 900; line-height: 1.12;
    inline-size: 116%; transform: scaleX(.86); transform-origin: left; letter-spacing: -.035em;
  }
  .next .row-result { color: var(--color-ice); }
  .exercise-thumbnail {
    inline-size: 96px; max-inline-size: 100%; block-size: auto; flex: 0 0 auto;
    aspect-ratio: 6 / 5; object-fit: cover;
  }
  img.exercise-thumbnail:not([src]) { opacity: 0; }
  .row-icon { inline-size: 1rem; block-size: 1rem; flex: 0 0 1rem; }
</style>
