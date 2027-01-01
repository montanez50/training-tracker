<script lang="ts">
  import type { WakeStatus } from './wake';
  let { enabled, state, disabled, toggle }: {
    enabled: boolean; state: WakeStatus; disabled: boolean; toggle(): void;
  } = $props();
  const copy: Record<WakeStatus, string> = {
    off: 'Desactivado',
    unsupported: 'No disponible en este navegador',
    paused: 'En pausa',
    pending: 'Activando…',
    held: 'Activo',
    released: 'Liberado; se intentará al volver',
    denied: 'No se pudo activar; puedes seguir registrando'
  };
</script>

<div class="screen-control">
  <button class="control screen-toggle" type="button" role="switch" aria-checked={enabled}
    aria-label="Pantalla: mantener pantalla encendida" aria-describedby="wake-lock-state"
    {disabled} onclick={toggle}>
    <span class={['screen-badge', enabled && state === 'held' && 'active']}>
      <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" aria-hidden="true">
        <rect x="2" y="2.5" width="12" height="9" rx="1.5"/><path d="M5 14h6M8 11.5V14"/>
      </svg>
      Pantalla
    </span>
  </button>
  <p id="wake-lock-state" class={state === 'off' || state === 'held' ? 'sr-only' : 'text-supporting text-muted-ink'}
    role="status">{copy[state]}</p>
</div>

<style>
  .screen-control { min-inline-size: 0; margin-inline-start: auto; text-align: end; }
  .screen-toggle { min-height: 48px; padding-inline: 0; border-radius: 999px; }
  .screen-badge {
    display: inline-flex; align-items: center; gap: 6px; padding: 4px 10px;
    border-radius: 999px; background: var(--color-slate-sheet); color: var(--color-muted-ink);
    font-size: var(--text-supporting); font-weight: 650;
  }
  .screen-badge.active { background: var(--color-ice); color: var(--color-ink); }
</style>
