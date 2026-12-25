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
  /*
   * The genres lie in 4 by 3 or in 6 by 2, and no pad is lower than 44 pixels. Upright and low, that leaves the card one line
   * for its songs.
   */
  .start {
    --gap: 5px;
    --columns: 4;
    --rows: 3;
    display: grid;
    height: 100%;
    grid-template: minmax(0, 1fr) 78px / minmax(0, 1fr);
    gap: 10px;
  }
  /* From here on it has room for the song of each part. `NextCard.svelte` asks for the same height. */
  @container start (min-height: 306px) {
    .start {
      grid-template-rows: minmax(0, 1fr) clamp(154px, 47cqh, 220px);
    }
  }
  /* As the moods lie, and with larger names. */
  @container start (min-height: 380px) {
    .start {
      --columns: 3;
      --rows: 4;
    }
  }
  /* A small window: three rows and the card would need 230 pixels. Six names have room beside each other from 394 on. */
  @container start (min-width: 394px) and (max-width: 519px) and (max-height: 229px) {
    .start {
      --columns: 6;
      --rows: 2;
    }
  }
  /* The smallest phone, held sideways, and other low rooms. What it opens with is seen as soon as it plays. */
  @container start ((max-width: 393px) and (max-height: 229px)) or ((max-width: 519px) and (max-height: 180px)) {
    .start {
      grid-template-rows: minmax(0, 1fr);
    }
    .opens {
      display: none;
    }
  }
  /* Beside each other. The names of the genres need their width more than the card does. */
  @container start (min-width: 520px) {
    .start {
      --columns: 6;
      --rows: 2;
      grid-template: minmax(0, 1fr) / minmax(394px, 1.5fr) minmax(0, 1fr);
      gap: 12px;
    }
  }
  @container start (min-width: 640px) {
    .start {
      --gap: 8px;
      grid-template-columns: minmax(412px, 1.5fr) minmax(0, 1fr);
    }
  }
  @container start (min-width: 520px) and (min-height: 160px) {
    .start {
      --gap: 8px;
      --columns: 4;
      --rows: 3;
      grid-template-columns: minmax(272px, 1fr) minmax(0, 1fr);
    }
  }
</style>
