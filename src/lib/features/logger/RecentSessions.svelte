<script lang="ts">
  import type { Snippet } from 'svelte';
  import type { RecentSession } from '$lib/db/logger';
  import { describeDate, describeSet } from './labels';
  let { sessions, children }: { sessions: RecentSession[]; children: Snippet } = $props();
</script>

<details class="session-history">
  <summary class="history-summary text-supporting font-semibold text-muted-ink">
    Sesiones recientes<span class="sr-only"> ({sessions.length})</span>
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor"
      stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 3 5 5-5 5" /></svg>
  </summary>
  {#if sessions.length === 0}
    <p class="pb-3 text-supporting text-muted-ink">No hay sesiones anteriores.</p>
  {:else}
    {#each sessions as session (session.log.workoutId)}
      <details class="border-t border-outline">
        <summary class="min-h-12 cursor-pointer py-3">
          <time datetime={session.localDate}>{describeDate(session.localDate)}</time>
          · {session.log.sets.length} {session.log.sets.length === 1 ? 'serie' : 'series'}
        </summary>
        <ol class="list-decimal pb-3 pl-6 text-supporting text-muted-ink">
          {#each session.log.sets as set}
            <li>{describeSet(set)}</li>
          {/each}
        </ol>
      </details>
    {/each}
  {/if}
  {@render children()}
</details>

<style>
  .history-summary {
    display: flex; align-items: center; justify-content: space-between; gap: 8px;
    min-height: 48px; padding-block: 12px; cursor: pointer;
  }
  .history-summary svg { flex: none; }
  details[open] > .history-summary svg { transform: rotate(90deg); }
  .session-history { padding-inline: 12px; }
</style>
