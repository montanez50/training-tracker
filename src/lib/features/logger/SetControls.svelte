<script lang="ts">
  import type { Draft } from '$lib/domain/types';
  import { parseReps, stepWeight } from '$lib/domain/sets';

  type Row = Draft['rows'][number];
  let { row, index, stepMilli, targetReps, unit, invalid, change, remove, apply }: {
    row: Row; index: number; stepMilli: number; targetReps: number; unit: Draft['unit']; invalid: boolean;
    change(value: Row): void; remove(): void; apply(): void;
  } = $props();

  function setWeight(weightText: string) {
    const repsText = weightText.trim() && !row.weightText.trim() && !row.repsText.trim() ? String(targetReps) : row.repsText;
    change({ weightText, repsText });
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

<section class="set rounded-sheet bg-slate-sheet p-3" aria-label={`Serie ${index + 1}`}>
  <h3 class="font-semibold">Serie {index + 1}</h3>
  <div class="metrics">
    <div>
      <label class="text-supporting" for={`set-weight-${index}`}>Peso ({unit})</label>
      <div class="stepper">
        <button type="button" class="control secondary" aria-label={`Reducir peso de la serie ${index + 1}`} onclick={() => bumpWeight(-1)}>−</button>
        <input id={`set-weight-${index}`} inputmode="decimal" autocomplete="off" value={row.weightText}
          aria-label={`Peso (${unit}) de la serie ${index + 1}`} aria-invalid={invalid}
          oninput={(e) => setWeight(e.currentTarget.value)} />
        <button type="button" class="control secondary" aria-label={`Aumentar peso de la serie ${index + 1}`} onclick={() => bumpWeight(1)}>+</button>
      </div>
    </div>
    <div>
      <label class="text-supporting" for={`set-reps-${index}`}>Repeticiones</label>
      <div class="stepper">
        <button type="button" class="control secondary" aria-label={`Reducir repeticiones de la serie ${index + 1}`} onclick={() => bumpReps(-1)}>−</button>
        <input id={`set-reps-${index}`} inputmode="numeric" autocomplete="off" value={row.repsText} placeholder={String(targetReps)}
          aria-label={`Repeticiones de la serie ${index + 1}`} aria-invalid={invalid}
          oninput={(e) => change({ ...row, repsText: e.currentTarget.value })} />
        <button type="button" class="control secondary" aria-label={`Aumentar repeticiones de la serie ${index + 1}`} onclick={() => bumpReps(1)}>+</button>
      </div>
    </div>
  </div>
  <div class="mt-2 flex flex-wrap gap-2">
    <button type="button" class="control secondary text-supporting" onclick={apply}
      aria-label={`Aplicar a todas las series los valores de la serie ${index + 1}`}>Aplicar a todas</button>
    <button type="button" class="control text-supporting text-muted-ink" onclick={remove}
      aria-label={`Quitar serie ${index + 1}`}>Quitar serie</button>
  </div>
</section>

<style>
  .metrics { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 10.25rem), 1fr)); gap: 0.75rem; margin-top: 0.5rem; }
  .stepper { display: grid; grid-template-columns: 3rem minmax(0, 1fr) 3rem; gap: 0.5rem; margin-top: 0.25rem; }
  .stepper .control { padding-inline: 0; }
  input {
    min-width: 0; min-height: 3rem; text-align: center; padding-inline: 0.25rem;
    background: var(--color-ink); border: 1px solid var(--color-outline-raised); border-radius: var(--radius-control);
  }
  input::placeholder { color: var(--color-muted-ink); }
  input[aria-invalid='true'] { border-color: var(--color-danger); }
</style>
