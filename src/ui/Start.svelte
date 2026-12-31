<script lang="ts">
  import { DEMO_MOODS } from '../app/demo.ts';
  import type { Board } from '../app/player.ts';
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
    /** The pads of the live Remixer. */
    board: Board | null;
    onstart: () => void;
    onretry: () => void;
  }
  const { view, opening, lost, onwish, board, onstart, onretry }: Props = $props();

  const failed = $derived(view.crates.length === 0 && (lost || !opening));
  const first = $derived(view.tracks[0]);
  const promise = $derived.by(() => {
    const { remixer } = view.wish;
    // Without loops there is one DJ.
    if (failed || !remixer) return 'Pick a mood. The DJ does the rest.';
    return remixer.on ? 'Pick a genre, or just start.' : 'Pick a mood, or just start.';
  });
</script>

<StartPage {promise}>
  {#snippet note()}
    <p role="status">
      {#if failed}
        The songs did not arrive. Check your connection.
      {:else if !opening && view.message}
        {view.message}
      {:else if view.jam}
        Once it plays, tap its parts in and out.
      {:else if first && !view.wish.remixer?.on}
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
      {board}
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
  /* There the choice of the DJ moves up to it, see `StartBay.svelte`. */
  @media (orientation: landscape) and (max-height: 374px) {
    p {
      margin-top: -18px;
    }
  }
  div {
    margin-bottom: max(12vh, env(safe-area-inset-bottom));
  }
</style>
