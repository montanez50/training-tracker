<script lang="ts">
  import type { RoutineRow } from '$lib/db/routines';
  import { exerciseLabel } from './labels';

  let { row, edit, log, disabled }: { row: RoutineRow; edit(): void; log(): void; disabled: boolean } = $props();
  let photo = $state<string | null>(null);
  const format = new Intl.NumberFormat('es', { maximumFractionDigits: 3 });

  $effect(() => {
    const url = row.exercise.thumbnail ? URL.createObjectURL(row.exercise.thumbnail) : null;
    photo = url;
    return () => { if (url) URL.revokeObjectURL(url); };
  });
</script>

<li class="exercise-row rounded-sheet bg-slate-sheet p-3">
  <div class="row-content">
    {#if photo}
      <img class="exercise-thumbnail rounded-control" src={photo} alt="Foto de la máquina" width="96" height="80" />
    {:else}
      <div class="exercise-thumbnail grid place-items-center rounded-control bg-ink px-1 text-center text-supporting text-muted-ink">
        Sin foto
      </div>
    {/if}
    <div class="row-details">
      <h3 class="text-exercise font-semibold">{exerciseLabel(row.exercise)}</h3>
      <p class="text-supporting text-muted-ink">{row.entry.targetSets} series · {row.entry.targetReps} repeticiones</p>
      {#if row.previousSet}
        <p class="text-supporting text-muted-ink">
          Última serie: {format.format(row.previousSet.weightMilli / 1000)} {row.previousSet.unit} × {row.previousSet.reps}
        </p>
      {:else}
        <p class="text-supporting text-muted-ink">Sin sesiones previas</p>
      {/if}
      {#if row.completed}<p class="text-supporting text-progress-up">Completado hoy</p>{/if}
    </div>
  </div>
  <div class="row-actions grid gap-2">
    <button class="control secondary" onclick={log} {disabled}
      aria-label={`${row.completed ? 'Revisar sesión de' : 'Registrar series de'} ${exerciseLabel(row.exercise)}`}>
      {#if row.completed}
        <svg class="mr-1 size-4 text-progress-up" aria-hidden="true" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2">
          <path d="m3 8 3 3 7-7" />
        </svg>
        Revisar
      {:else}
        Registrar
      {/if}
    </button>
    <button class="control text-supporting text-muted-ink" onclick={edit} {disabled} aria-label={`Editar ${exerciseLabel(row.exercise)}`}>
      Editar
    </button>
  </div>
</li>

<style>
  .exercise-row, .row-content { display: flex; flex-wrap: wrap; align-items: center; gap: 0.75rem; }
  .exercise-row { overflow-wrap: anywhere; }
  .row-content { flex: 1 1 13.5rem; min-inline-size: 0; }
  .row-details { flex: 1 1 7rem; min-inline-size: 0; }
  .exercise-thumbnail {
    inline-size: 96px; max-inline-size: 100%; block-size: auto; flex: 0 0 auto;
    aspect-ratio: 6 / 5; object-fit: cover;
  }
  .row-actions { flex: 0 1 auto; min-inline-size: 0; margin-inline-start: auto; }
  @media (max-width: 22rem) {
    .row-actions { display: flex; flex: 1 1 100%; flex-wrap: wrap; }
    .row-actions .control { flex: 1 1 auto; }
  }
</style>
