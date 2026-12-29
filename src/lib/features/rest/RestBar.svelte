<script lang="ts">
  import { restPresets, type RestDuration } from '$lib/db/rest';
  import type { RestView } from './clock';
  let { view, disabled, error, start, stop }: {
    view: RestView; disabled: boolean; error: string; start(duration: RestDuration): void; stop(): void;
  } = $props();
  const display = $derived(`${Math.floor(view.seconds / 60)}:${String(view.seconds % 60).padStart(2, '0')}`);
</script>

{#snippet presets()}
  <div class="presets flex flex-wrap gap-2">
    {#each restPresets as duration}
      <button class="control secondary grow" type="button" {disabled} onclick={() => start(duration)}
        aria-label={`Iniciar descanso de ${duration} segundos`}>{duration} s</button>
    {/each}
  </div>
{/snippet}

<aside class="rest-dock surface-panel" aria-label="Temporizador de descanso">
  <div class="flex flex-wrap items-center justify-between gap-x-2">
    <h2 class="font-semibold">Descanso</h2>
    {#if view.phase === 'running'}
      <span class="countdown font-display text-ice" role="timer" aria-label={`Tiempo restante: ${view.seconds} segundos`}>{display}</span>
    {:else if view.phase === 'finished'}
      <p class="font-semibold text-progress-up" role="status">Descanso terminado</p>
    {:else}
      <p class="text-supporting text-muted-ink">Sin temporizador</p>
    {/if}
    {#if view.phase !== 'idle'}
      <button class="control quiet" type="button" {disabled} onclick={stop}>Detener</button>
    {/if}
  </div>
  {#if view.phase === 'idle'}
    {@render presets()}
  {:else}
    <details>
      <summary class="cursor-pointer text-supporting text-muted-ink">Cambiar duración</summary>
      {@render presets()}
    </details>
  {/if}
  {#if error}<p role="alert" class="mt-2 text-supporting text-danger">{error}</p>{/if}
</aside>

<style>
  .rest-dock {
    position: sticky; bottom: max(0.5rem, env(safe-area-inset-bottom));
    z-index: 2; margin-top: 1rem; padding: 0.5rem 0.75rem;
  }
  .secondary { border-color: var(--color-outline-raised); }
  .countdown { font-size: 1.5rem; font-weight: 800; }
  .presets { margin-top: .375rem; }
  summary { min-height: 48px; padding-block: .75rem; }
</style>
