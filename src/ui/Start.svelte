<script lang="ts">
  import type { Track } from '../core/ports.ts';
  import Plug from './Plug.svelte';
  import StartPage from './StartPage.svelte';

  interface Props {
    first: Track | null;
    /** Why the last set ended. */
    problem: string | null;
    canStart: boolean;
    opening: boolean;
    failed: boolean;
    onstart: () => void;
    onretry: () => void;
  }
  const { first, problem, canStart, opening, failed, onstart, onretry }: Props = $props();
</script>

<StartPage
  promise="Hear a song you know. About a minute later, hear it mix itself into the next one."
>
  {#snippet note()}
    <p role="status">
      {#if failed}
        The songs did not arrive. Check your connection.
      {:else if !opening && problem}
        {problem}
      {:else if first}
        First up: {first.title}{first.artist ? `, ${first.artist}` : ''}
      {/if}
    </p>
  {/snippet}
  <div>
    <Plug everywhere goesIn disabled={!canStart && !failed} onclick={failed ? onretry : onstart}>
      <span>{failed ? 'Try again' : 'Start Set'}</span>
    </Plug>
  </div>
</StartPage>

<style>
  div {
    margin-bottom: max(12vh, env(safe-area-inset-bottom));
  }
  span {
    line-height: 104px;
    white-space: nowrap;
  }
</style>
