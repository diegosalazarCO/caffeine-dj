<script lang="ts">
  import type { PlaceView } from '../app/jam-view.ts';
  import type { StyleId } from '../core/jam/loops.ts';
  import { genresHeld } from './lib/board.ts';
  import StylePads from './StylePads.svelte';

  interface Props {
    places: readonly PlaceView[];
    /** They act as soon as a finger comes down. Not where a finger may want to scroll. */
    strikes?: boolean;
    onlock: (style: StyleId) => void;
  }
  const { places, strikes = false, onlock }: Props = $props();
</script>

<!-- What the DJ may play while the music is on, in words and as pads. The place around it says how high those are. -->
<div class="genres">
  <p>
    <b>{genresHeld(places)}</b>{#if !places.some(({ isLocked }) => isLocked)}, or tap the ones you
      want{/if}
  </p>
  <StylePads {places} {strikes} {onlock} />
</div>

<style>
  .genres {
    display: grid;
    grid-template-rows: 24px var(--genres);
  }
  p {
    line-height: 20px;
  }
</style>
