<script lang="ts">
  import type { PlaceView } from '../app/jam-view.ts';
  import type { StyleId } from '../core/jam/loops.ts';
  import { genresHeld, isFew } from './lib/board.ts';
  import StylePads from './StylePads.svelte';

  interface Props {
    places: readonly PlaceView[];
    /** They act as soon as a finger comes down. Not where a finger may want to scroll. */
    strikes?: boolean;
    /** Without the words, in the height that a button has. */
    bare?: boolean;
    onlock: (style: StyleId) => void;
  }
  const { places, strikes = false, bare = false, onlock }: Props = $props();
</script>

<!-- What the DJ may play while the music is on, in words and as pads. The place around it says how high those are. -->
<div class={['genres', { few: isFew(places), bare }]} style:--count={places.length}>
  <p>
    <b>{genresHeld(places)}</b>{#if !places.some(({ isLocked }) => isLocked)}, or tap the ones you
      want{/if}
  </p>
  <div class="pads"><StylePads {places} {strikes} {onlock} /></div>
</div>

<style>
  .genres {
    display: grid;
    grid-template-rows: 24px var(--genres);
  }
  /* All beside each other, as high as `--few` says. */
  .few {
    grid-template-rows: 24px var(--few);
  }
  .bare {
    grid-template-rows: 44px;
  }
  .bare p {
    display: none;
  }
  .few .pads {
    --columns: var(--count);
    --rows: 1;
  }
  .pads {
    min-height: 0;
  }
  p {
    line-height: 20px;
  }
</style>
