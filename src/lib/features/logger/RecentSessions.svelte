<script lang="ts">
  import type { RecentSession } from '$lib/db/logger';
  import { describeDate, describeSet } from './labels';
  let { sessions }: { sessions: RecentSession[] } = $props();
</script>

<details class="rounded-sheet border border-outline-raised bg-slate-sheet px-3">
  <summary class="min-h-12 cursor-pointer py-3 font-semibold">Sesiones recientes ({sessions.length})</summary>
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
</details>
