<script lang="ts">
  import type { HandRow, JamView } from '../app/jam-view.ts';
  import type { Board } from '../app/player.ts';
  import BoardPad from './BoardPad.svelte';
  import { loopLook } from './lib/board.ts';
  import { LAYER_NAMES } from './lib/styles.ts';

  interface Props {
    jam: JamView;
    board: Board;
  }
  const { jam, board }: Props = $props();

  const here = $derived(jam.places.find(({ state }) => state === 'here')?.style ?? null);
  /** What sounds goes out, as on the board. Everything else comes in. */
  function press({ layer }: HandRow, { sound, state }: HandRow['loops'][number]) {
    if (state === 'in') board.toggle(layer);
    else board.put(sound);
  }
</script>

<!-- All that can sound now, part by part: the songs of this variation first, and then others of the genre. -->
<div class="grid">
  {#each jam.hand as row (row.layer)}
    <h3 id="row-{row.layer}">{LAYER_NAMES[row.layer]}</h3>
    <div role="group" aria-labelledby="row-{row.layer}">
      {#each row.loops as loop (loop.sound)}
        <BoardPad wraps look={loopLook(row, loop, here)} onpress={() => press(row, loop)} />
      {/each}
    </div>
  {/each}
</div>

<style>
  .grid {
    display: grid;
    grid-template-columns: max-content minmax(0, 960px);
    align-items: center;
    gap: 6px 14px;
  }
  h3 {
    margin: 0;
    font-size: inherit;
    font-weight: 700;
  }
  .grid > div {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(100px, 1fr));
    /* Room for a word above a song of two lines. */
    grid-auto-rows: 56px;
    gap: 6px;
  }
  /* On a phone the songs need the whole width. */
  @media (max-width: 599px) {
    .grid {
      grid-template-columns: minmax(0, 1fr);
    }
    h3 {
      margin-top: 8px;
    }
  }
</style>
