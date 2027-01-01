<script lang="ts">
  import type { Draft } from '$lib/domain/types';
  import { parseReps, parseWeight, stepWeight } from '$lib/domain/sets';

  type Row = Draft['rows'][number];
  let { row, index, stepMilli, targetReps, unit, invalid, change }: {
    row: Row; index: number; stepMilli: number; targetReps: number; unit: Draft['unit']; invalid: boolean;
    change(value: Row): void;
  } = $props();

  const weightError = $derived(invalid && parseWeight(row.weightText) === null);
  const repsError = $derived(invalid && parseReps(row.repsText) === null);
  let weightInput: HTMLInputElement;
  let repsInput: HTMLInputElement;

  function setWeight(weightText: string) {
    change({ ...row, weightText });
  }

  function bumpWeight(direction: 1 | -1) {
    const value = stepWeight(row.weightText, direction * stepMilli);
    if (value !== null) setWeight(value);
  }

  function bumpReps(direction: 1 | -1) {
    const current = row.repsText.trim() ? parseReps(row.repsText) : targetReps;
    if (current !== null && Number.isSafeInteger(current + direction)) {
      change({ ...row, repsText: String(Math.max(1, current + direction)) });
    }
  }
</script>

<section class="set" aria-label={`Valores de la serie ${index + 1}`}>
  <div class="metrics">
    <div class="metric">
      <div class="metric-heading">
        <label class="text-supporting" for={`set-weight-${index}`}>Peso ({unit})</label>
        <button type="button" class="control quiet suggestion text-supporting" disabled={row.weightText === '0'}
          onclick={() => { setWeight('0'); weightInput.focus(); }}>Sin peso</button>
      </div>
      <div class="stepper">
        <button type="button" class="control secondary" aria-label={`Reducir peso de la serie ${index + 1}`} onclick={() => bumpWeight(-1)}>−</button>
        <input bind:this={weightInput} id={`set-weight-${index}`} class={{ compact: row.weightText.length >= 3 }} inputmode="decimal" autocomplete="off" value={row.weightText}
          aria-label={`Peso (${unit}) de la serie ${index + 1}`} aria-invalid={weightError}
          aria-describedby={weightError ? `set-weight-error-${index}` : undefined}
          oninput={(e) => setWeight(e.currentTarget.value)} />
        <button type="button" class="control secondary" aria-label={`Aumentar peso de la serie ${index + 1}`} onclick={() => bumpWeight(1)}>+</button>
      </div>
      {#if weightError}
        <p id={`set-weight-error-${index}`} class="mt-2 text-supporting text-danger">Introduce un peso de 0 o más, con hasta 3 decimales.</p>
      {/if}
    </div>
    <div class="metric">
      <div class="metric-heading">
        <label class="text-supporting" for={`set-reps-${index}`}>Reps</label>
        <button type="button" class="control quiet suggestion text-supporting" disabled={row.repsText === String(targetReps)}
          onclick={() => { change({ ...row, repsText: String(targetReps) }); repsInput.focus(); }}>Usar {targetReps} reps</button>
      </div>
      <div class="stepper">
        <button type="button" class="control secondary" aria-label={`Reducir repeticiones de la serie ${index + 1}`} onclick={() => bumpReps(-1)}>−</button>
        <input bind:this={repsInput} id={`set-reps-${index}`} class={{ compact: (row.repsText || String(targetReps)).length >= 3 }}
          inputmode="numeric" autocomplete="off" value={row.repsText} placeholder={String(targetReps)}
          aria-label={`Reps de la serie ${index + 1}`} aria-invalid={repsError}
          aria-describedby={repsError ? `set-reps-error-${index}` : undefined}
          oninput={(e) => change({ ...row, repsText: e.currentTarget.value })} />
        <button type="button" class="control secondary" aria-label={`Aumentar repeticiones de la serie ${index + 1}`} onclick={() => bumpReps(1)}>+</button>
      </div>
      {#if repsError}
        <p id={`set-reps-error-${index}`} class="mt-2 text-supporting text-danger">Introduce un número entero de reps mayor que 0.</p>
      {/if}
    </div>
  </div>
</section>

<style>
  .set { container-type: inline-size; padding: 2px 10px 18px; }
  .metrics { display: grid; gap: 10px; }
  .metric { min-inline-size: 0; }
  .metric-heading { display: flex; align-items: center; flex-wrap: wrap; justify-content: space-between; gap: 0 4px; min-height: 48px; }
  .metrics label { display: block; line-height: 1.25; font-weight: 650; color: var(--color-muted-ink); }
  .metric-heading .suggestion {
    color: var(--color-ice); min-height: 48px; min-inline-size: 0;
    padding: 0 2px; text-align: start; line-height: 1.1;
  }
  .stepper {
    display: grid; grid-template-columns: 48px minmax(0, 1fr) 48px;
    background: var(--color-ink); border: 1px solid var(--color-outline-raised); border-radius: var(--radius-control);
  }
  .stepper .control { min-inline-size: 0; min-height: 48px; padding-inline: 0; background: transparent; border: 0; }
  .stepper .control:active:not(:disabled) { background: var(--color-raised); }
  input {
    min-width: 0; min-height: 52px; line-height: 1.1; text-align: center; padding-inline: 1px;
    font-family: var(--font-display); font-size: 1.75rem; font-weight: 900; background: transparent;
    border-inline: 1px solid var(--color-outline-raised);
  }
  @container (min-width: 19.5rem) {
    .metrics { grid-template-columns: minmax(0, 1.12fr) minmax(0, 1fr); gap: 12px; }
    .metric-heading { align-content: space-between; }
    input { font-size: 2rem; }
  }
  input.compact { font-size: 1.125rem; font-weight: 750; }
  input::placeholder { color: var(--color-muted-ink); }
  input[aria-invalid='true'] { border-color: var(--color-danger); }
</style>
