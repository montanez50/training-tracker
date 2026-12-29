<script lang="ts">
  import type { RoutineRow } from '$lib/db/routines';
  import { exerciseLabel } from './labels';

  let { row, edit, log, disabled, next = false }: {
    row: RoutineRow; edit(): void; log(origin?: DOMRect): void; disabled: boolean; next?: boolean;
  } = $props();
  let photo = $state<string | null>(null);
  let thumbnail = $state<HTMLImageElement>();
  const format = new Intl.NumberFormat('es', { maximumFractionDigits: 3 });

  $effect(() => {
    const url = row.exercise.thumbnail ? URL.createObjectURL(row.exercise.thumbnail) : null;
    photo = url;
    return () => { if (url) URL.revokeObjectURL(url); };
  });
</script>

<li class={['exercise-row', next && 'next']}>
  <button class="row-content" type="button" {disabled} onclick={() => log(photo ? thumbnail?.getBoundingClientRect() : undefined)}
    aria-label={`${row.completed ? 'Revisar sesión de' : 'Registrar series de'} ${exerciseLabel(row.exercise)}`}>
    {#if photo}
      <img bind:this={thumbnail} class="exercise-thumbnail rounded-control" src={photo} alt="Foto de la máquina" width="96" height="80" />
    {:else}
      <span class="exercise-thumbnail grid place-items-center rounded-control bg-slate-sheet px-1 text-center text-supporting text-muted-ink">
        Sin foto
      </span>
    {/if}
    <span class="row-details">
      <span class="row-name block">{exerciseLabel(row.exercise)}</span>
      <span class="block text-supporting text-muted-ink">{row.entry.targetSets} series · {row.entry.targetReps} rep.</span>
      {#if row.previousSet}
        <span class="row-result block text-supporting text-muted-ink">
          Última serie: {format.format(row.previousSet.weightMilli / 1000)} {row.previousSet.unit} × {row.previousSet.reps}
        </span>
      {:else}
        <span class="block text-supporting text-muted-ink">Sin sesiones previas</span>
      {/if}
      {#if row.completed}<span class="block text-supporting text-progress-up">Completado hoy</span>{/if}
    </span>
    <svg class={row.completed ? 'row-icon text-progress-up' : 'row-icon text-muted-ink'} aria-hidden="true"
      viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
      <path d={row.completed ? 'm3 8 3 3 7-7' : 'm6 3 5 5-5 5'} />
    </svg>
  </button>
  <button class="control quiet row-edit" type="button" onclick={edit} {disabled} aria-label={`Editar ${exerciseLabel(row.exercise)}`}>
    <svg class="size-5" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
      <circle cx="4" cy="10" r="1.5" /><circle cx="10" cy="10" r="1.5" /><circle cx="16" cy="10" r="1.5" />
    </svg>
  </button>
</li>

<style>
  .exercise-row {
    display: grid; grid-template-columns: minmax(0, 1fr) 3rem; align-items: center;
    border: 1px solid transparent; border-bottom-color: var(--color-outline); overflow-wrap: anywhere;
  }
  .exercise-row.next {
    border-color: var(--color-outline); border-radius: var(--radius-sheet);
    background: linear-gradient(115deg, var(--color-raised), var(--color-slate-sheet));
  }
  .row-content {
    display: flex; flex-wrap: wrap; align-items: center; gap: 0.625rem; min-inline-size: 0;
    min-block-size: 3rem; padding: 0.625rem; text-align: start; cursor: pointer;
    border-radius: var(--radius-control); transition: background-color var(--press-duration) ease-out;
  }
  .row-content:active:not(:disabled) { background: var(--color-raised); }
  .row-content:disabled { cursor: not-allowed; opacity: 0.65; }
  .row-details { flex: 1 1 6rem; min-inline-size: 0; }
  .row-name { font-family: var(--font-display); font-size: var(--text-exercise); font-weight: 750; line-height: 1.2; }
  .next .row-result { color: var(--color-ice); }
  .exercise-thumbnail {
    inline-size: 96px; max-inline-size: 100%; block-size: auto; flex: 0 0 auto;
    aspect-ratio: 6 / 5; object-fit: cover;
  }
  .row-icon { inline-size: 1rem; block-size: 1rem; flex: 0 0 1rem; }
  .row-edit { min-inline-size: 48px; inline-size: 48px; padding-inline: 0; }
</style>
