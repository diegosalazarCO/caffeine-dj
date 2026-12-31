<script lang="ts">
  import type { JamView } from '../app/jam-view.ts';
  import type { Board } from '../app/player.ts';
  import type { Wish } from '../core/wish.ts';
  import DjChoice from './DjChoice.svelte';
  import Genres from './Genres.svelte';
  import PadGrid from './PadGrid.svelte';

  interface Props {
    jam: JamView;
    board: Board;
    wish: Wish;
    /** The genres are not on the main screen. */
    hasPads: boolean;
    onwish: (change: Partial<Wish>) => void;
  }
  const { jam, board, wish, hasPads, onwish }: Props = $props();
</script>

<!-- What the sheet has of the live Remixer: who plays, which genres, and every loop that can sound now. -->
<DjChoice live {wish} {onwish} />
{#if hasPads}
  <div class="genres">
    <Genres places={jam.places} onlock={(style) => board.lock(style)} />
  </div>
{/if}
<div class="grid"><PadGrid {jam} {board} /></div>

<style>
  .genres {
    --gap: 6px;
    --columns: 4;
    --rows: 4;
    --genres: 228px;
    --few: 56px;
    margin-top: 12px;
  }
  .grid {
    margin: 20px 0 4px;
  }
  @media (min-width: 700px), (orientation: landscape) {
    .genres {
      --columns: 7;
      --rows: 2;
      --genres: 106px;
    }
  }
</style>
