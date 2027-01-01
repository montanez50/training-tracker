<script lang="ts">
  import { onMount } from 'svelte';
  import type { Exercise, ExerciseDetails, Photo, Targets, WeightUnit } from '$lib/domain/types';
  import type { PreparedPhoto } from '$lib/domain/photos';
  import { PhotoConflict } from '$lib/db/photos';
  import { RoutineAssignmentConflict, type RoutineRow } from '$lib/db/routines';
  import PhotoEditor from '$lib/features/photos/PhotoEditor.svelte';
  import { PhotoInputError, prepareThumbnail } from '$lib/features/photos/processing';
  import { exerciseLabel } from './labels';

  type Input = { details: ExerciseDetails; targets: Targets; exerciseId: string; photo?: PreparedPhoto };
  let { mode, existing, choices, save, cancel, remove, loadPhoto }: {
    mode: 'create' | 'edit' | 'assign';
    existing: RoutineRow | null;
    choices: Exercise[];
    save(input: Input): Promise<void>;
    cancel(): void;
    remove(): Promise<void>;
    loadPhoto(id: string): Promise<Photo | undefined>;
  } = $props();

  let dialog: HTMLDialogElement;
  let heading: HTMLHeadingElement;
  let form: HTMLFormElement;
  let discardDialog: HTMLDialogElement;
  let keepButton: HTMLButtonElement;
  let closeOrigin: HTMLElement | null;
  let initialFields: string;
  let busy = $state(false);
  let photoBusy = $state(false);
  let selection = $state<Parameters<typeof prepareThumbnail> | null>(null);
  let error = $state('');
  let nameInvalid = $state(false);
  let confirmRemove = $state(false);
  const needsName = $derived(!existing?.exercise.photoId && !selection);
  const stepFormat = new Intl.NumberFormat('es', { useGrouping: false, maximumFractionDigits: 3 });

  onMount(() => {
    initialFields = fieldValues();
    dialog.showModal();
    if (mode === 'assign') form.querySelector('select')?.focus();
    else heading.focus();
  });

  function fieldValues() {
    return JSON.stringify([...new FormData(form)]);
  }

  function requestClose(origin: HTMLElement | null) {
    if (busy) return;
    if (mode === 'assign' || (!selection && !photoBusy && fieldValues() === initialFields)) {
      cancel();
      return;
    }
    closeOrigin = origin;
    discardDialog.showModal();
    keepButton.focus();
  }

  function keepChanges() {
    discardDialog.close();
    (closeOrigin?.isConnected ? closeOrigin : heading).focus();
  }

  async function submit(event: SubmitEvent) {
    event.preventDefault();
    if (busy || photoBusy) return;
    const data = new FormData(form);
    const nickname = String(data.get('nickname') ?? '');
    if (mode !== 'assign' && needsName && !nickname.trim()) {
      nameInvalid = true;
      form.querySelector<HTMLInputElement>('[name="nickname"]')?.focus();
      return;
    }
    const step = String(data.get('step') ?? '2.5').trim().replace(',', '.');
    const stepMilli = /^\d+(?:\.\d{1,3})?$/.test(step) ? Math.round(Number(step) * 1000) : 0;
    if (!Number.isSafeInteger(stepMilli) || stepMilli <= 0) {
      error = 'Introduce un incremento positivo con hasta tres decimales.';
      form.querySelector<HTMLInputElement>('#exercise-step')?.focus();
      return;
    }
    busy = true;
    error = '';
    try {
      const photo = selection ? await prepareThumbnail(...selection) : undefined;
      await save({
        exerciseId: String(data.get('exerciseId') ?? ''),
        details: {
          nickname,
          setupNotes: String(data.get('notes') ?? ''),
          unit: (data.get('unit') ?? 'kg') as WeightUnit,
          stepMilli
        },
        targets: { targetSets: Number(data.get('sets')), targetReps: Number(data.get('reps')) },
        photo
      });
    } catch (cause) {
      error = cause instanceof RoutineAssignmentConflict
        ? 'Este ejercicio ya se añadió a este día con otros objetivos. Cancela y edita la asignación existente.'
        : cause instanceof PhotoConflict
          ? 'La foto cambió en otra pestaña. Vuelve a abrir el ejercicio antes de reemplazarla.'
        : cause instanceof PhotoInputError
          ? 'No se pudo preparar el recorte. Vuelve a intentarlo o conserva la foto anterior.'
        : 'No se pudieron guardar los cambios. Revisa los datos y vuelve a intentarlo.';
    } finally {
      busy = false;
    }
  }

  async function confirmRemoval() {
    if (busy) return;
    busy = true;
    error = '';
    try {
      await remove();
    } catch {
      error = 'No se pudo quitar el ejercicio. Vuelve a intentarlo.';
    } finally {
      busy = false;
    }
  }
</script>

<dialog bind:this={dialog} class="work-sheet" aria-labelledby="editor-title"
  oncancel={(event) => {
    event.preventDefault();
    if (discardDialog.open) return;
    requestClose(document.activeElement instanceof HTMLElement ? document.activeElement : null);
  }}>
  <header class="sheet-header screen-heading">
    <h2 bind:this={heading} id="editor-title" tabindex="-1" class="display-title condensed-title editor-title">
      {mode === 'assign' ? 'Elegir ejercicio existente' : mode === 'edit' ? 'Editar ejercicio' : 'Añadir ejercicio'}
    </h2>
    <button class="control quiet" type="button" disabled={busy} onclick={(event) => requestClose(event.currentTarget)}>Cancelar</button>
  </header>
  <form bind:this={form} id="exercise-form" class="sheet-body" onsubmit={submit}>
    <fieldset disabled={busy} class="grid min-w-0 gap-3">
      {#if mode === 'assign'}
        <label>Ejercicio
          <select name="exerciseId" required>
            <option value="">Selecciona un ejercicio</option>
            {#each choices as exercise (exercise.id)}
              <option value={exercise.id}>{exerciseLabel(exercise)}</option>
            {/each}
          </select>
        </label>
      {:else}
        <PhotoEditor existing={existing?.exercise ?? null} load={loadPhoto}
          change={(value) => {
            selection = value ? [value.photo, value.crop] : null;
            if (value) nameInvalid = false;
          }}
          processing={(value) => { photoBusy = value; }}
          skip={() => form.querySelector<HTMLInputElement>('[name="nickname"]')?.focus()} />
        <label>
          {needsName ? 'Nombre del ejercicio' : 'Nombre opcional'}
          <input name="nickname" maxlength="80" value={existing?.exercise.nickname ?? ''} aria-required={needsName}
            aria-invalid={nameInvalid} aria-describedby={nameInvalid ? 'exercise-name-error' : undefined}
            oninput={() => { nameInvalid = false; }} />
        </label>
        {#if nameInvalid}
          <p id="exercise-name-error" role="alert" class="text-supporting text-danger">Introduce un nombre si el ejercicio no tiene foto.</p>
        {/if}
        <label>Notas de ajuste
          <textarea name="notes" maxlength="500" rows="2" placeholder="Por ejemplo, asiento 4">{existing?.exercise.setupNotes ?? ''}</textarea>
        </label>
        <div class="field-pair">
          <label>Unidad
            <select name="unit" value={existing?.exercise.unit ?? 'kg'}>
              <option value="kg">kg</option>
              <option value="lb">lb</option>
            </select>
          </label>
          <label>Incremento de peso
            <input id="exercise-step" name="step" inputmode="decimal" required
              value={stepFormat.format((existing?.exercise.stepMilli ?? 2500) / 1000)} />
          </label>
        </div>
      {/if}
      <div class="field-pair">
        <label>Series objetivo
          <input name="sets" type="number" inputmode="numeric" min="1" step="1" required value={existing?.entry.targetSets ?? 3} />
        </label>
        <label>Repeticiones objetivo
          <input name="reps" type="number" inputmode="numeric" min="1" step="1" required value={existing?.entry.targetReps ?? 10} />
        </label>
      </div>
      {#if mode === 'edit'}
        <p class="text-supporting text-muted-ink">El nombre y los ajustes se comparten entre días. Las series y repeticiones objetivo solo cambian en este día.</p>
        {#if confirmRemove}
          <p>Se quitará de este día, pero conservarás el ejercicio y su historial.</p>
          <div class="flex flex-wrap gap-2">
            <button type="button" class="control secondary text-danger" onclick={confirmRemoval}>Confirmar que se quite</button>
            <button type="button" class="control secondary" onclick={() => { confirmRemove = false; }}>Conservar</button>
          </div>
        {:else}
          <button type="button" class="control secondary justify-self-start" onclick={() => { confirmRemove = true; }}>
            Quitar de este día
          </button>
        {/if}
      {/if}
    </fieldset>
  </form>
  <footer class="sheet-footer grid gap-2">
    {#if error}<p role="alert" class="text-supporting text-danger">{error}</p>{/if}
    <button class="control primary sheet-save" type="submit" form="exercise-form" disabled={busy || photoBusy}>
      {busy ? 'Guardando…' : 'Guardar'}
    </button>
  </footer>
  <dialog bind:this={discardDialog} role="alertdialog" class="discard-dialog surface-panel p-4"
    aria-labelledby="exercise-discard-title" aria-describedby="exercise-discard-message"
    oncancel={(event) => { event.preventDefault(); event.stopPropagation(); keepChanges(); }}>
    <h3 id="exercise-discard-title" class="text-exercise font-semibold">¿Descartar los cambios?</h3>
    <p id="exercise-discard-message" class="mt-1 text-supporting">Los cambios de este ejercicio no se han guardado.</p>
    <div class="mt-4 flex flex-wrap gap-2">
      <button bind:this={keepButton} class="control secondary" type="button" onclick={keepChanges}>Conservar cambios</button>
      <button class="control secondary text-danger" type="button" onclick={cancel}>Descartar cambios</button>
    </div>
  </dialog>
</dialog>

<style>
  .editor-title { font-size: clamp(1.5rem, 8vw, 2.25rem); }
  label { display: grid; gap: 0.25rem; min-width: 0; font-weight: 600; }
  input, select, textarea {
    min-height: 3rem; width: 100%; padding: 0.5rem 0.75rem; font-weight: 400;
    border: 1px solid var(--color-outline-raised); border-radius: var(--radius-control); background: var(--color-ink);
  }
  .secondary { border-color: var(--color-outline-raised); }
  .discard-dialog { position: fixed; inset: 0; margin: auto; width: min(calc(100% - 2rem), 24rem); }
  .discard-dialog::backdrop { background: #0000009c; }
  .field-pair { display: grid; gap: 0.75rem; grid-template-columns: repeat(auto-fit, minmax(min(100%, 8rem), 1fr)); }
</style>
