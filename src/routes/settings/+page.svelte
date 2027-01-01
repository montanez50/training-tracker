<script lang="ts">
  import { onMount, tick } from 'svelte';
  import { createDatabase } from '$lib/db/schema';
  import { backupCollections, countBackup, createBackupRepository, type BackupCounts } from '$lib/db/backup';
  import { GenerationChanged } from '$lib/db/generation';
  import { localDay } from '$lib/domain/workout-date';
  import { BackupError, encodeBackup, validateBackup, type ValidatedBackup } from '$lib/features/backup/format';

  type Preview = { backup: ValidatedBackup; current: BackupCounts; incoming: BackupCounts; generation: string; name: string };
  let repository: ReturnType<typeof createBackupRepository> | undefined;
  let ready = $state(false);
  let busy = $state<'reading' | 'exporting' | 'replacing' | null>(null);
  let preview = $state.raw<Preview | null>(null);
  let picker: HTMLInputElement;
  let heading = $state<HTMLHeadingElement>();
  let restoreButton = $state<HTMLButtonElement>();
  let error = $state('');
  let status = $state('');

  const labels: Record<keyof BackupCounts, string> = {
    routineEntries: 'Asignaciones de rutina', exercises: 'Ejercicios', photos: 'Fotos',
    workouts: 'Entrenamientos', exerciseLogs: 'Sesiones de ejercicio', drafts: 'Borradores'
  };
  const date = new Intl.DateTimeFormat('es', { dateStyle: 'medium', timeStyle: 'short' });

  onMount(() => {
    const db = createDatabase();
    repository = createBackupRepository(db);
    ready = true;
    return () => { db.close(); };
  });

  function describe(cause: unknown, fallback: string) {
    if (cause instanceof GenerationChanged) return 'Los datos locales cambiaron desde la vista previa. Selecciona la copia de nuevo para revisar los cambios.';
    if (!(cause instanceof BackupError)) return fallback;
    if (cause.code === 'size') return 'La copia excede el límite de 32 MB o contiene una imagen que supera el límite permitido.';
    if (cause.code === 'version') return 'El formato o la versión de esta copia no es compatible.';
    return 'La copia contiene datos o imágenes no válidos. No se modificaron tus datos.';
  }

  async function inspectFile(event: Event) {
    const input = event.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file || busy || !repository) return;
    error = ''; status = ''; preview = null; busy = 'reading';
    try {
      const backup = await validateBackup(file);
      const current = await repository.preview();
      preview = { backup, current: current.counts, incoming: countBackup(backup.data), generation: current.generation, name: file.name };
    } catch (cause) {
      error = describe(cause, 'No se pudo leer la copia. No se modificaron tus datos.');
    } finally {
      busy = null;
    }
    await tick();
    if (preview) heading?.focus();
  }

  async function exportCurrent() {
    if (busy || !repository) return;
    error = ''; status = ''; busy = 'exporting';
    try {
      const { data } = await repository.read();
      const now = new Date();
      const url = URL.createObjectURL(await encodeBackup(data, now));
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = `entrenamiento-${localDay(now).date}.json`;
      document.body.append(anchor);
      try { anchor.click(); }
      finally { anchor.remove(); setTimeout(() => URL.revokeObjectURL(url), 10_000); }
      status = 'Descarga solicitada. Guarda la copia en un lugar privado.';
    } catch (cause) {
      error = describe(cause, 'No se pudo exportar la copia. Inténtalo de nuevo.');
    } finally { busy = null; }
  }

  async function cancel() {
    preview = null; error = ''; status = 'Restauración cancelada. No se modificaron tus datos.';
    await tick();
    restoreButton?.focus();
  }

  async function replace() {
    if (!preview || busy || !repository) return;
    error = ''; status = ''; busy = 'replacing';
    try {
      await repository.replace(preview.backup, preview.generation, preview.current);
      preview = null;
    } catch (cause) {
      error = describe(cause, 'No se pudo restaurar la copia. Tus datos anteriores se conservaron.');
      if (cause instanceof GenerationChanged) preview = null;
    } finally { busy = null; }
  }
</script>

<svelte:head><title>Ajustes · Registro de entrenamiento</title></svelte:head>
<header class="screen-heading pb-5">
  <h1 class="condensed-title">Ajustes</h1>
  <nav aria-label="Navegación principal"><a class="control quiet" href="/">Rutina</a></nav>
  <p>Los datos se guardan en este dispositivo. Si borras los datos del sitio, puedes perderlos.</p>
</header>

<section class="backup-panel surface-panel grid gap-3 p-4" aria-labelledby="backup-title">
  <h2 id="backup-title" class="text-exercise font-semibold">Copias de seguridad</h2>
  <p class="text-muted-ink">La copia JSON incluye tus fotos personales y tus entrenamientos. Guárdala en un lugar privado.</p>
  <input bind:this={picker} type="file" accept="application/json,.json" hidden onchange={inspectFile} />
  {#if !preview}
    <div class="flex flex-wrap gap-2">
      <button class="control primary" type="button" disabled={!ready || Boolean(busy)} onclick={exportCurrent}>Exportar JSON</button>
      <button bind:this={restoreButton} class="control secondary" type="button" disabled={!ready || Boolean(busy)}
        onclick={() => picker.click()}>Restaurar JSON</button>
    </div>
  {:else}
    <section class="restore-preview grid gap-3 rounded-sheet border border-outline-raised bg-raised p-4" aria-labelledby="preview-title">
      <h3 bind:this={heading} id="preview-title" tabindex="-1" class="text-exercise font-semibold">Vista previa de la copia</h3>
      <p class="break-words text-supporting text-muted-ink">{preview.name} · {date.format(new Date(preview.backup.exportedAt))}</p>
      <table class="w-full table-fixed text-supporting">
        <caption class="sr-only">Comparación de datos actuales y de la copia</caption>
        <thead><tr><th scope="col" class="text-left">Datos</th><th scope="col">Actual</th><th scope="col">Copia</th></tr></thead>
        <tbody>
          {#each backupCollections as key}
            <tr class="border-t border-outline-raised">
              <th scope="row" class="py-2 pr-2 text-left font-normal">{labels[key]}</th>
              <td class="text-center">{preview.current[key]}</td>
              <td class="text-center">{preview.incoming[key]}</td>
            </tr>
          {/each}
        </tbody>
      </table>
      <p><strong>Los datos no se combinarán.</strong> Se sustituirán los entrenamientos, las fotos y los borradores actuales. El temporizador se detendrá.</p>
      <div class="flex flex-wrap gap-2">
        <button class="control secondary" type="button" disabled={Boolean(busy)} onclick={exportCurrent}>Exportar datos actuales</button>
        <button class="control secondary" type="button" disabled={Boolean(busy)} onclick={cancel}>Cancelar</button>
        <button class="control secondary replace" type="button" disabled={Boolean(busy)} onclick={replace}>Reemplazar datos locales</button>
      </div>
    </section>
  {/if}
  {#if busy}
    <p class="text-supporting" role="status">
      {busy === 'reading' ? 'Validando copia…' : busy === 'exporting' ? 'Preparando descarga…' : 'Restaurando datos…'}
    </p>
  {:else if status}
    <p class="text-supporting text-muted-ink" role="status">{status}</p>
  {/if}
  {#if error}<p class="text-supporting text-danger" role="alert">{error}</p>{/if}
</section>
<a class="control secondary mt-4" href="/">Volver a la rutina</a>

<style>
  .backup-panel, .restore-preview {
    grid-template-columns: minmax(0, 1fr);
    padding-inline: clamp(8px, 4vw, 16px);
    overflow-wrap: anywhere;
  }
  .restore-preview thead th:first-child { width: 50%; }
  .restore-preview .control { max-inline-size: 100%; }
  .backup-panel .secondary { border-color: var(--color-outline-raised); }
  .backup-panel .replace { border-color: var(--color-danger); color: var(--color-danger); }
</style>
