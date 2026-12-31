<script lang="ts">
  import type { PlaceView } from '../app/jam-view.ts';
  import type { StyleId } from '../core/jam/loops.ts';
  import { isFew, MOST_FEW, placeLooks } from './lib/board.ts';
  import { digitFor } from './lib/keys.ts';
  import TilePad from './TilePad.svelte';

  interface Props {
    places: readonly PlaceView[];
    /** They act as soon as a finger comes down. Not where a finger may want to scroll. */
    strikes?: boolean;
    /** Locks it in, or lets it go. */
    onlock: (style: StyleId) => void;
  }
  const { places, strikes = false, onlock }: Props = $props();

  const looks = $derived(placeLooks(places));
  /** They lie in 7 by 2, in 5 by 3 or in 4 by 4, a few in one row or in 2 by 2. What they leave free has no name, as on the real thing. */
  const free = $derived((isFew(places) ? MOST_FEW : 16) - places.length);
</script>

<!-- The genres, as the moods of the other DJ. Those that are plugged in are all it plays, and without any it plays every one. -->
<div class="room">
  <div class="genres" role="group" aria-label="Genres">
    {#each looks as look, i (look.tile.label)}
      <div style:--i={i}>
        <TilePad
          {...look}
          {strikes}
          shortcut={digitFor(i + 1)}
          onpress={() => onlock(places[i]!.style)}
        />
      </div>
    {/each}
    {#each { length: free }, i}<i style:--i={looks.length + i}></i>{/each}
  </div>
</div>

<style>
  /* It fills the place around it, which says how many lie beside each other, in `--columns` and `--rows`. */
  .room {
    container-type: size;
    height: 100%;
  }
  .genres {
    --wide: calc((100cqw + var(--gap)) / var(--columns) - var(--gap));
    --high: calc((100cqh + var(--gap)) / var(--rows) - var(--gap));
    /* On the smallest pads only the tip of a plug shows, beside a small word. */
    --tuck: max(0px, 84px - var(--wide));
    --name: clamp(11.5px, min(var(--wide) * 0.19, var(--high) * 0.33), 24px);
    position: relative;
    display: grid;
    height: 100%;
    grid-template: repeat(var(--rows), minmax(0, 1fr)) / repeat(var(--columns), minmax(0, 1fr));
    gap: var(--gap);
  }
  .genres > * {
    --column: mod(var(--i), var(--columns));
    min-width: 0;
  }
  /* In front of the cables that run behind the pads, as they are. One that would begin another row has no height. */
  i {
    position: absolute;
    top: calc(round(down, var(--i) / var(--columns), 1) * (var(--high) + var(--gap)));
    left: calc(var(--column) * (var(--wide) + var(--gap)));
    width: var(--wide);
    height: calc(clamp(0, var(--columns) * var(--rows) - var(--i), 1) * var(--high));
    border-radius: 8px;
    background: var(--blank);
    box-shadow: inset 0 0 0 1.5px var(--rule);
  }
</style>
