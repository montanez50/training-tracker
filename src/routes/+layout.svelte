<script lang="ts">
  import '../app.css';
  import { onMount } from 'svelte';
  import { initPwa } from '$lib/pwa/registration';

  let { children } = $props();
  let offlineReady = $state(false);
  let updateAvailable = $state(false);
  let registrationFailed = $state(false);
  let update: (() => Promise<void>) | undefined;

  onMount(() => {
    if (!import.meta.env.PROD) return;
    void initPwa({
      ready: () => { offlineReady = true; },
      waiting: () => { updateAvailable = true; },
      error: () => { registrationFailed = true; }
    }).then((activate) => { update = activate; }).catch(() => { registrationFailed = true; });
  });
</script>

<svelte:head>
  <title>Registro de entrenamiento</title>
  {#if import.meta.env.PROD}<link rel="manifest" href="/manifest.webmanifest" />{/if}
</svelte:head>

<a class="skip-link" href="#main-content">Ir al contenido</a>
<div class="shell">
  <header class="app-header flex flex-wrap items-center justify-between gap-2">
    <a class="brand control" href="/">Registro de entrenamiento</a>
    <nav aria-label="Navegación principal"><a class="control secondary" href="/settings">Ajustes</a></nav>
  </header>
  <main id="main-content" tabindex="-1">
    {@render children()}
  </main>
  {#if updateAvailable}
    <aside class="notice" aria-label="Actualización">
      <p>Hay una versión nueva. Guarda tus cambios antes de recargar.</p>
      <button class="control secondary" onclick={() => void update?.().catch(() => { registrationFailed = true; })}>
        Actualizar ahora
      </button>
    </aside>
  {/if}
  <div class="status-line" role="status">
    {#if registrationFailed}
      <p>No se pudo preparar el modo sin conexión. Vuelve a cargar cuando tengas conexión.</p>
    {:else if offlineReady}
      <p>Disponible sin conexión</p>
    {/if}
  </div>
</div>
