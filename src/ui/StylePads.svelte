<script lang="ts">
  import type { PlaceView } from '../app/jam-view.ts';
  import type { StyleId } from '../core/jam/loops.ts';
  import { STYLE_TILES } from './lib/styles.ts';
  import TilePad from './TilePad.svelte';

  interface Props {
    places: readonly PlaceView[];
    /** Where to begin, or not there after all. */
    onpick: (style: StyleId) => void;
  }
  const { places, onpick }: Props = $props();

  const isPicked = ({ state }: PlaceView) => state === 'coming' || state === 'loading';
  const picking = $derived(places.some(isPicked));
</script>

<!-- Before the start: where the live Remixer begins. In the place of the moods, and as large as all of them. -->
<div class="room">
  <div class="styles" role="group" aria-label="Styles">
    {#each places as place, i (place.style)}
      {const tile = $derived(STYLE_TILES[place.style])}
      {const none = $derived(place.state === 'none')}
      <div style:--i={i}>
        <TilePad
          {tile}
          {none}
          on={isPicked(place)}
          pale={picking && !isPicked(place)}
          canPress={!none}
          small={none ? 'None' : ''}
          spoken="{tile.label}{none ? ', none' : ''}"
          onpress={() => onpick(place.style)}
        />
      </div>
    {/each}
    <!-- As on the board, where another pad has this place. -->
    <i></i>
  </div>
</div>

<style>
  .room {
    container-type: size;
    position: absolute;
    inset: 0 auto 0 0;
    width: min(var(--across), 1240px);
  }
  .styles {
    --columns: 2;
    --gap: 6px;
    --rows: 4;
    --wide: calc((100cqw + var(--gap)) / var(--columns) - var(--gap));
    --high: calc((100cqh + var(--gap)) / var(--rows) - var(--gap));
    display: grid;
    height: 100%;
    grid-template: repeat(var(--rows), minmax(0, 1fr)) / repeat(var(--columns), minmax(0, 1fr));
    gap: var(--gap);
  }
  .styles > div {
    --column: mod(var(--i), var(--columns));
    min-width: 0;
  }
  i {
    border-radius: 8px;
    background: var(--blank);
  }
  @media (min-width: 700px), (orientation: landscape) {
    .styles {
      --columns: 4;
      --rows: 2;
      --gap: 10px;
    }
  }
</style>
