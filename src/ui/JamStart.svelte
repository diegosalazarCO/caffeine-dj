<script lang="ts">
  import type { JamView } from '../app/jam-view.ts';
  import type { Board } from '../app/player.ts';
  import NextCard from './NextCard.svelte';
  import StylePads from './StylePads.svelte';

  interface Props {
    jam: JamView;
    board: Board;
  }
  const { jam, board }: Props = $props();
</script>

<!-- Before the live Remixer starts: what it may play, and what it opens with. In the place of the moods, and as large. -->
<div class="room">
  <div class="start">
    <div class="genres">
      <StylePads places={jam.places} onlock={(style) => board.lock(style)} />
    </div>
    <div class="opens">
      <NextCard
        next={jam.next}
        onbrowse={(step) => board.browse(step)}
        onswap={(part) => board.swap(part)}
      />
    </div>
  </div>
</div>

<style>
  .room {
    container: start / size;
    position: absolute;
    inset: 0 auto 0 0;
    width: min(var(--across), 1240px);
    touch-action: none;
  }
  /* Upright and low: two rows of genres leave the card the room for all its songs. */
  .start {
    --gap: 5px;
    --columns: 5;
    --rows: 2;
    display: grid;
    height: 100%;
    grid-template: 97px minmax(0, 1fr) / minmax(0, 1fr);
    gap: 10px;
  }
  @container start (max-width: 329px) or (min-height: 320px) {
    .start {
      --columns: 3;
      --rows: 3;
      --tenth: none;
      grid-template-rows: minmax(0, 1fr) clamp(78px, 47cqh, 220px);
    }
  }
  /* Too narrow and too low for the songs of each part. The card names them in one line. */
  @container start (max-width: 329px) and (max-height: 319px) {
    .start {
      grid-template-rows: minmax(0, 1fr) 78px;
    }
  }
  /* The smallest phone, held sideways. What it opens with is seen as soon as it plays. */
  @container start (max-width: 499px) and (max-height: 159px) {
    .opens {
      display: none;
    }
  }
  @container start (min-width: 500px) {
    .start {
      --gap: 8px;
      --columns: 5;
      --rows: 2;
      --tenth: block;
      grid-template: minmax(0, 1fr) / minmax(0, 1.5fr) minmax(0, 1fr);
      gap: 12px;
    }
  }
  @container start (min-width: 500px) and (min-height: 160px) {
    .start {
      --columns: 3;
      --rows: 3;
      --tenth: none;
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
  }
</style>
