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

<div class="flex flex-wrap items-center gap-x-3 gap-y-1">
  <button class="control secondary" type="button" role="switch" aria-checked={enabled}
    aria-describedby="wake-lock-state" {disabled} onclick={toggle}>Mantener pantalla encendida</button>
  <span id="wake-lock-state" class="text-supporting text-muted-ink" role="status">{copy[state]}</span>
</div>

<style>
  [aria-checked='true'] { border-color: var(--color-ice); color: var(--color-ice); }
</style>
