<script lang="ts">
  import type { JamView } from '../app/jam-view.ts';
  import type { Board } from '../app/player.ts';
  import BoardPad from './BoardPad.svelte';
  import Genres from './Genres.svelte';
  import { asleep, genresHeld, layerLook } from './lib/board.ts';
  import { STYLE_TILES } from './lib/styles.ts';
  import NextCard from './NextCard.svelte';

  interface Props {
    jam: JamView;
    board: Board;
    canMix: boolean;
    onmix: () => void;
    /** There is room for the genres. Without it a button that wears their colours opens the sheet that has them. */
    hasGenres: boolean;
    /** Any pad was pressed, so nobody has to explain them any more. */
    onplayed: () => void;
    onmore: () => void;
  }
  const { jam, board, canMix, onmix, hasGenres, onplayed, onmore }: Props = $props();

  const press =
    <What extends unknown[]>(act: (...what: What) => void) =>
    (...what: What) => {
      onplayed();
      act(...what);
    };

  const isAwake = $derived(jam.hand.length > 0);
  const held = $derived(genresHeld(jam.places));
  const isChoosing = $derived(jam.places.some(({ isLocked }) => isLocked));
  /** Those that may play. */
  const lights = $derived(
    jam.places
      .filter(({ isLocked }) => isLocked || !isChoosing)
      .map(({ style }) => STYLE_TILES[style].colour),
  );
</script>

<!-- What is heard on top, what comes next below it, and what the DJ may choose from. -->
<div class="board">
  <div class="now" role="group" aria-label="What plays">
    {#each jam.layers as view (view.layer)}
      {const look = $derived(layerLook(view))}
      <BoardPad
        strikes
        look={isAwake ? look : asleep(look)}
        onpress={press(() => board.toggle(view.layer))}
      />
    {/each}
  </div>
  <div class="next">
    <NextCard
      next={jam.next}
      onbrowse={press((step) => board.browse(step))}
      onswap={press((part) => board.swap(part))}
      {onmix}
      {canMix}
    />
  </div>
  {#if hasGenres}
    <Genres places={jam.places} onlock={press((style) => board.lock(style))} />
  {:else}
    <button class="held" aria-haspopup="dialog" aria-label="Genres: {held}" onclick={onmore}>
      <span>{held}</span>
      <span class="lights">
        {#each lights as colour (colour)}<i style:background={colour}></i>{/each}
      </span>
    </button>
  {/if}
</div>

<style>
  /*
   * The place around it says how high a pad is in `--high`, how high both rows of songs are in `--song`, and those of the
   * genres in `--genres`.
   */
  .board {
    display: grid;
    grid-template-rows: var(--share, none);
    gap: calc(2 * var(--gap));
    height: 100%;
    /* It never scrolls, and two thumbs that slip apart would make the page larger. */
    touch-action: none;
  }
  .now {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    grid-auto-rows: var(--high);
    gap: var(--gap);
  }
  .held {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 12px;
    min-height: 44px;
    padding: 0 12px;
    border-radius: 8px;
    background: var(--blank);
    font-weight: 700;
    white-space: nowrap;
  }
  .lights {
    display: flex;
    flex: 0 1 150px;
    height: 14px;
  }
  .lights i {
    flex: 1;
  }
  /* A phone held sideways, and a low window: what comes next stands beside what plays. */
  @media (max-height: 480px), (min-width: 600px) and (max-height: 699px) {
    .board {
      grid-template: auto auto / repeat(2, minmax(0, 1fr));
      column-gap: 12px;
    }
    .next {
      grid-area: 1 / 2 / 3 / 3;
    }
  }
</style>
