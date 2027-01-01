<script lang="ts">
  import type { RecentSession } from '$lib/db/logger';
  import { describeDate, describeSet } from './labels';
  let { sessions }: { sessions: RecentSession[] } = $props();
</script>

<details class="session-history">
  <summary class="history-summary text-supporting font-semibold text-muted-ink">
    Historial
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor"
      stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 3 5 5-5 5" /></svg>
  </summary>
  {#each sessions as session (session.log.workoutId)}
    <section class="pb-3">
      <h3 class="text-supporting font-semibold">
        <time datetime={session.localDate}>{describeDate(session.localDate)}</time>
      </h3>
      <ol class="list-decimal pl-6 text-supporting text-muted-ink">
        {#each session.log.sets as set}
          <li>{describeSet(set)}</li>
        {/each}
      </ol>
    </section>
  {/each}
</details>

<style>
  .history-summary {
    display: flex; align-items: center; gap: 8px;
    width: fit-content; min-height: 48px; padding-block: 12px; cursor: pointer;
  }
  .history-summary svg { flex: none; }
  details[open] > .history-summary svg { transform: rotate(90deg); }
  .session-history { padding-inline: 12px; }
</style>
