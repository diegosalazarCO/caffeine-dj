<script lang="ts">
  import { DEMO_MOODS } from '../app/demo.ts';
  import type { SessionView } from '../app/view.ts';
  import type { Wish } from '../core/wish.ts';
  import Plug from './Plug.svelte';
  import StartBay from './StartBay.svelte';
  import StartPage from './StartPage.svelte';

  interface Props {
    view: SessionView;
    opening: boolean;
    /** The songs cannot be had right now. */
    lost: boolean;
    onwish: (change: Partial<Wish>) => void;
    onstart: () => void;
    onretry: () => void;
  }
  const { view, opening, lost, onwish, onstart, onretry }: Props = $props();

  const failed = $derived(view.crates.length === 0 && (lost || !opening));
  const first = $derived(view.tracks[0]);
</script>

<StartPage promise="Pick a mood. The DJ does the rest.">
  {#snippet note()}
    <p role="status">
      {#if failed}
        The songs did not arrive. Check your connection.
      {:else if !opening && view.message}
        {view.message}
      {:else if first}
        First up: {first.title}{first.artist ? `, ${first.artist}` : ''}
      {/if}
    </p>
  {/snippet}
  {#if failed}
    <div>
      <Plug everywhere goesIn={false} disabled={opening} onclick={onretry}>
        {opening ? 'Trying…' : 'Try again'}
      </Plug>
    </div>
  {:else}
    <StartBay
      {view}
      moods={DEMO_MOODS}
      {opening}
      looking="Looking for the songs…"
      {onwish}
      {onstart}
    />
  {/if}
</StartPage>

<style>
  /* Room for two lines and no more, or the pads would move under the finger when another song is first. */
  p {
    display: -webkit-box;
    overflow: hidden;
    height: 40px;
    margin-top: -10px;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 2;
    line-clamp: 2;
  }
  @media (min-width: 700px), (orientation: landscape) {
    p {
      height: 20px;
      -webkit-line-clamp: 1;
      line-clamp: 1;
    }
  }
  div {
    margin-bottom: max(12vh, env(safe-area-inset-bottom));
  }
</style>
