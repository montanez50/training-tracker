<script lang="ts">
  import { onMount } from 'svelte';
  import { cropFor, defaultCrop, sameCrop, settingsFor, type CropSettings } from '$lib/domain/photos';
  import type { Crop, Exercise, Photo } from '$lib/domain/types';
  import { normalizePhoto, PhotoInputError } from './processing';

  let { existing, load, change, processing, skip }: {
    existing: Exercise | null;
    load(id: string): Promise<Photo | undefined>;
    change(value: { photo: Photo; crop: Crop } | null): void;
    processing(value: boolean): void;
    skip(): void;
  } = $props();

  let camera: HTMLInputElement;
  let picker: HTMLInputElement;
  let original = $state<Photo | null>(null);
  let selected = $state<Photo | null>(null);
  let settings = $state(defaultCrop());
  let url = $state('');
  let busy = $state(false);
  let error = $state('');
  let alive = true;
  const crop = $derived(selected ? cropFor(selected.width, selected.height, settings) : null);
  const originalSettings = $derived(original && existing?.crop
    ? settingsFor(original.width, original.height, existing.crop) : defaultCrop());

  onMount(() => {
    const id = existing?.photoId;
    if (id) void load(id).then((photo) => {
      if (!alive) return;
      if (photo) original = photo;
      else error = 'No se encontró la foto guardada. Puedes elegir otra.';
    }).catch(() => {
      if (alive) error = 'No se pudo abrir la foto guardada. Puedes elegir otra.';
    });
    return () => { alive = false; };
  });

  $effect(() => {
    const blob = selected?.blob ?? existing?.thumbnail ?? original?.blob;
    const current = blob ? URL.createObjectURL(blob) : '';
    url = current;
    return () => { if (current) URL.revokeObjectURL(current); };
  });

  function stage(photo: Photo, next: CropSettings) {
    selected = photo;
    settings = next;
    const nextCrop = cropFor(photo.width, photo.height, next);
    const unmodified = photo.id === original?.id &&
      sameCrop(nextCrop, cropFor(photo.width, photo.height, originalSettings));
    change(unmodified ? null : { photo, crop: nextCrop });
  }

  function adjust(property: keyof CropSettings, value: string) {
    if (selected) stage(selected, { ...settings, [property]: Number(value) });
  }

  async function choose(event: Event) {
    const input = event.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file || busy) return;
    error = '';
    busy = true;
    processing(true);
    try {
      const photo = await normalizePhoto(file);
      if (alive) stage(photo, defaultCrop());
    } catch (cause) {
      if (!alive) return;
      const reason = cause instanceof PhotoInputError ? cause.reason : 'decode';
      error = reason === 'size' ? 'Elige un archivo de foto de hasta 24 MB.'
        : reason === 'dimensions' ? 'La imagen es demasiado grande. Prueba con una versión más pequeña.'
        : 'No se pudo abrir o preparar esa foto. Vuelve a intentarlo o elige una imagen JPEG, PNG o WebP.';
    } finally {
      if (alive) {
        busy = false;
        processing(false);
      }
    }
  }

  function reset() {
    selected = null;
    change(null);
    error = '';
    skip();
  }
</script>

<section class="photo-tools grid gap-2 pb-3" aria-labelledby="photo-title">
  <h3 id="photo-title" class="text-exercise font-semibold">Foto de la máquina</h3>
  <p class="text-supporting text-muted-ink">La rutina muestra el recorte; el registro conserva la foto completa.</p>
  <div class="flex flex-wrap gap-2">
    <button type="button" class="control secondary text-supporting" disabled={busy} onclick={() => camera.click()}>Tomar foto</button>
    <button type="button" class="control secondary text-supporting" disabled={busy} onclick={() => picker.click()}>Elegir foto</button>
    {#if selected}
      <button type="button" class="control quiet text-supporting" disabled={busy} onclick={reset}>
        {existing?.photoId ? 'Conservar foto actual' : 'Quitar foto'}
      </button>
    {/if}
  </div>
  <input bind:this={camera} type="file" accept="image/*" capture="environment" hidden onchange={choose} />
  <input bind:this={picker} type="file" accept="image/*,.heic,.heif" hidden onchange={choose} />
  {#if busy}<p role="status" class="text-supporting">Preparando foto…</p>{/if}
  {#if error}<p role="alert" class="text-supporting text-danger">{error}</p>{/if}
  {#if url}
    <figure class="preview">
      <div class="crop-window rounded-control bg-ink">
        {#if crop}
          <img src={url} alt="Vista previa del recorte para la rutina"
            style:width={`${100 / crop.width}%`} style:height={`${100 / crop.height}%`}
            style:left={`${-100 * crop.x / crop.width}%`} style:top={`${-100 * crop.y / crop.height}%`} />
        {:else}
          <img class="saved-preview" src={url} alt="Vista previa de la foto guardada" />
        {/if}
      </div>
      <figcaption class="text-supporting text-muted-ink">{selected ? 'Recorte para la rutina' : 'Foto actual'}</figcaption>
    </figure>
  {/if}
  {#if selected}
    <div class="crop-controls">
      <label>Acercamiento
        <input type="range" min="1" max="3" step="0.01" value={settings.zoom} disabled={busy}
          oninput={(event) => adjust('zoom', event.currentTarget.value)} />
      </label>
      <label>Posición horizontal
        <input type="range" min="0" max="1" step="0.01" value={settings.horizontal} disabled={busy}
          oninput={(event) => adjust('horizontal', event.currentTarget.value)} />
      </label>
      <label>Posición vertical
        <input type="range" min="0" max="1" step="0.01" value={settings.vertical} disabled={busy}
          oninput={(event) => adjust('vertical', event.currentTarget.value)} />
      </label>
    </div>
  {:else if original}
    <button class="control secondary justify-self-start" type="button" disabled={busy}
      onclick={() => original && stage(original, originalSettings)}>Ajustar recorte</button>
  {/if}
</section>

<style>
  .secondary { border-color: var(--color-outline-raised); }
  .preview { max-width: 15rem; }
  .preview figcaption { margin-top: 0.25rem; }
  .crop-window { position: relative; overflow: hidden; aspect-ratio: 6 / 5; }
  .crop-window img { position: absolute; max-width: none; }
  .saved-preview { inset: 0; width: 100%; height: 100%; object-fit: cover; }
  .crop-controls { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 10rem), 1fr)); gap: 0.5rem; }
  .crop-controls label { display: grid; font-size: var(--text-supporting); }
  input[type='range'] { width: 100%; min-height: 3rem; accent-color: var(--color-ice); }
</style>
