<script lang="ts">
  import type { JamView } from '../app/jam-view.ts';
  import type { Board } from '../app/player.ts';
  import { isFew } from './lib/board.ts';
  import NextCard from './NextCard.svelte';
  import StylePads from './StylePads.svelte';

  interface Props {
    jam: JamView;
    board: Board;
  }
  const { jam, board }: Props = $props();

  const few = $derived(isFew(jam.places));
</script>

<!-- Before the live Remixer starts: what it may play, and what it opens with. In the place of the moods, and as large. -->
<div class="room">
  <div
    class={['start', { few, square: few && jam.places.length > 2 }]}
    style:--count={jam.places.length}
  >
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
  /*
   * The genres lie in 4 by 4, in 5 by 3 or in 7 by 2. No pad is lower than 44 pixels, and none is narrower than 59, or the
   * longest name would not fit. Upright and low, that leaves the card one line for its songs.
   */
  .start {
    --gap: 4px;
    --columns: 4;
    --rows: 4;
    display: grid;
    height: 100%;
    grid-template: minmax(0, 1fr) 78px / minmax(0, 1fr);
    gap: 10px;
  }
  @container start (min-width: 312px) and (max-height: 275px) {
    .start {
      --columns: 5;
      --rows: 3;
    }
  }
  /* From here on it has room for the song of each part. `NextCard.svelte` asks for the same sizes. */
  @container start (min-width: 312px) and (min-height: 306px) {
    .start {
      --columns: 5;
      --rows: 3;
      grid-template-rows: minmax(0, 1fr) 154px;
    }
  }
  /* And from here on for four rows as well, which it leaves as high as a thumb. */
  @container start (min-height: 355px) {
    .start {
      --gap: 5px;
      --columns: 4;
      --rows: 4;
      grid-template-rows: minmax(0, 1fr) clamp(154px, min(47cqh, 100cqh - 201px), 220px);
    }
  }
  /* A small window: three rows and the card would need 230 pixels. */
  @container start ((min-width: 443px) and (max-width: 519px) and (max-height: 229px)) or ((min-width: 520px) and (max-width: 551px) and (max-height: 159px)) {
    .start {
      --columns: 7;
      --rows: 2;
    }
  }
  /* The smallest phones, held sideways, and other low rooms. What it opens with is seen as soon as it plays. */
  @container start ((max-width: 311px) and (max-height: 275px)) or ((max-width: 442px) and (max-height: 229px)) or ((max-width: 519px) and (max-height: 180px)) or ((max-width: 551px) and (max-height: 159px)) {
    .start {
      grid-template-rows: minmax(0, 1fr);
    }
    .opens {
      display: none;
    }
  }
  /* Beside each other. The names of the genres need their width more than the card does. */
  @container start (min-width: 552px) {
    .start {
      --gap: 4px;
      --columns: 7;
      --rows: 2;
      grid-template: minmax(0, 1fr) / minmax(437px, 1.8fr) minmax(0, 1fr);
    }
  }
  @container start (min-width: 520px) and (min-height: 160px) {
    .start {
      --gap: 8px;
      --columns: 5;
      --rows: 3;
      grid-template: minmax(0, 1fr) / minmax(327px, 1fr) minmax(0, 1fr);
      gap: 12px;
    }
  }
  @container start (min-width: 520px) and (min-height: 200px) {
    .start {
      --columns: 4;
      --rows: 4;
      grid-template-columns: minmax(272px, 1fr) minmax(0, 1fr);
    }
  }
  /* A few genres lie beside each other, and three or four in two rows where both are as high as a thumb. */
  .few.start {
    --columns: var(--count);
    --rows: 1;
  }
  @container start ((max-width: 519px) and (min-height: 180px)) or ((min-width: 520px) and (min-height: 160px)) {
    .square.start {
      --columns: 2;
      --rows: 2;
    }
  }
  /* They leave room for the card where fourteen do not. */
  @container start (max-width: 519px) and (min-height: 140px) and (max-height: 275px) {
    .few.start {
      grid-template-rows: minmax(0, 1fr) 78px;
    }
    .few .opens {
      display: block;
    }
  }
</style>
