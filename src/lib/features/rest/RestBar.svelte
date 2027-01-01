<script lang="ts">
  import { restPresets, type RestDuration } from '$lib/db/rest';
  import type { RestView } from './clock';
  let { view, disabled, error, start, stop }: {
    view: RestView; disabled: boolean; error: string; start(duration: RestDuration): void; stop(): void;
  } = $props();
  const display = $derived(`${Math.floor(view.seconds / 60)}:${String(view.seconds % 60).padStart(2, '0')}`);
</script>

<aside class="rest-dock" aria-label="Temporizador de descanso">
  <div class="rest-row">
    <h2 class="font-semibold">Descanso</h2>
    {#if view.phase === 'idle'}
      <div class="presets" role="group" aria-label="Duración del descanso">
        {#each restPresets as duration}
          <button class="control quiet" type="button" {disabled} onclick={() => start(duration)}
            aria-label={`Iniciar descanso de ${duration} segundos`}>{duration} s</button>
        {/each}
      </div>
    {:else if view.phase === 'running'}
      <span class="countdown font-display text-ice" role="timer" aria-label={`Tiempo restante: ${view.seconds} segundos`}>{display}</span>
    {:else}
      <p class="text-supporting font-semibold text-progress-up" role="status">Descanso terminado</p>
    {/if}
    {#if view.phase !== 'idle'}
      <button class="control quiet" type="button" {disabled} onclick={stop}>Detener</button>
    {/if}
  </div>
  {#if error}<p role="alert" class="mt-2 text-supporting text-danger">{error}</p>{/if}
</aside>

<style>
  .rest-dock {
    position: sticky; bottom: max(0.5rem, env(safe-area-inset-bottom));
    z-index: 2; margin-top: 8px; padding: 4px 10px;
    border-radius: var(--radius-sheet); border: 1px solid var(--color-rule);
    background: var(--color-slate-sheet); overflow-wrap: anywhere;
  }
  .rest-row, .presets {
    display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 0 4px;
  }
  .rest-row > h2 { color: var(--color-muted-ink); font-size: var(--text-supporting); }
  .countdown { font-size: 1.5rem; font-weight: 800; }
  .presets .control { min-height: 48px; padding-inline: 8px; }
  .presets .control + .control { border-inline-start: 1px solid var(--color-rule); border-radius: 0; }
</style>
