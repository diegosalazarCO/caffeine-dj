<script lang="ts">
  import { DEMO_MOODS } from '../app/demo.ts';
  import type { Board } from '../app/player.ts';
  import type { SessionView } from '../app/view.ts';
  import type { Wish } from '../core/wish.ts';
  import type { Track } from '../core/ports.ts';
  import DjPads from './DjPads.svelte';
  import FigureChoice from './FigureChoice.svelte';
  import Help from './Help.svelte';
  import type { ChosenFigure } from './leg/figures.ts';
  import LiveParts from './LiveParts.svelte';
  import Setting from './Setting.svelte';
  import Sheet from './Sheet.svelte';
  import SongList from './SongList.svelte';

  interface Props {
    view: SessionView;
    /** The pads of the live Remixer. */
    board: Board | null;
    queued: readonly string[];
    /** They are not on the main screen. */
    hasPads: boolean;
    onwish: (change: Partial<Wish>) => void;
    onqueue: (track: Track) => void;
    /** Null where none can be drawn. */
    figure: ChosenFigure | null;
    onfigure: (figure: ChosenFigure) => void;
    onclose: () => void;
  }
  const { view, board, queued, hasPads, onwish, onqueue, figure, onfigure, onclose }: Props =
    $props();

  // The list stays the same object while the view is a new one ten times a second.
  const crates = $derived(view.crates);
  const credited = $derived(crates.flatMap(({ tracks }) => tracks));
  const label = $derived(hasPads ? (view.jam ? 'Genres' : 'Moods') : view.jam ? 'Parts' : 'Songs');

  const CREDITS = 'https://github.com/diegosalazarCO/caffeine-dj/blob/main/CREDITS.md';
</script>

<Sheet {label} {onclose}>
  {#snippet header()}
    <p>{view.jam ? 'Tap a loop to bring it in.' : 'Tap a song to hear it next.'}</p>
  {/snippet}
  {#if view.jam && board}
    <LiveParts jam={view.jam} {board} wish={view.wish} {hasPads} {onwish} />
    <Setting title="Where the loops come from">
      <SongList {view} found={credited} {queued} onqueue={null} />
      <p>
        The artists share these songs under the licence beside each. We took them apart, shortened
        and re-encoded them, and the app mixes the parts. Other loops are from remixes by nerviomix,
        and a few of them hold short, changed bits of other singers’ voices.
        {@render more()}
      </p>
    </Setting>
  {:else}
    {#if hasPads}
      <div class="pads">
        <DjPads {view} moods={DEMO_MOODS} {onwish} />
      </div>
    {/if}
    <SongList {view} {queued} {onqueue} />
    <p>
      The artists share these songs under the licence beside each. We shortened and re-encoded them,
      and the app mixes them.
      {@render more()}
    </p>
  {/if}
  {#if figure}
    <FigureChoice {figure} {onfigure} />
  {/if}
  <Help live={view.jam !== null} />
</Sheet>

{#snippet more()}
  <a href={CREDITS} target="_blank" rel="noopener">All credits</a>
{/snippet}

<style>
  .pads {
    --across: 100vw - var(--left) - var(--right);
    --down: 242px;
    margin: 4px 0 16px;
  }
  @media (min-width: 700px), (orientation: landscape) {
    .pads {
      --down: 118px;
    }
  }
  @media (min-width: 700px) and (min-height: 600px) {
    p {
      font-size: 17px;
    }
  }
</style>
