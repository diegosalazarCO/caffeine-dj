<script lang="ts">
  import type { JamView } from '../app/jam-view.ts';
  import type { Board } from '../app/player.ts';
  import BoardPad from './BoardPad.svelte';
  import {
    asleep,
    dropLook,
    guestLook,
    layerLook,
    MORE_LOOK,
    placeLook,
    type PadLook,
  } from './lib/board.ts';

  interface Props {
    jam: JamView;
    /** Of the music that is heard. The colours move with it. */
    bpm: number | null;
    board: Board;
    /** Any pad was pressed, so nobody has to explain them any more. */
    onplayed: () => void;
    onmore: () => void;
  }
  const { jam, bpm, board, onplayed, onmore }: Props = $props();

  const isAwake = $derived(jam.hand.length > 0);
  const awake = (look: PadLook) => (isAwake ? look : asleep(look));

  const press = (act: () => void) => () => {
    onplayed();
    act();
  };
</script>

<!-- What is heard on top, and where to go below. -->
<div class="board" style:--beat={bpm && `${60 / bpm}s`}>
  <div class="group" role="group" aria-label="What plays">
    {#each jam.layers as view (view.layer)}
      <BoardPad
        strikes
        look={awake(layerLook(view))}
        onpress={press(() => board.toggle(view.layer))}
      />
    {/each}
    <BoardPad strikes look={awake(guestLook(jam))} onpress={press(() => board.guest())} />
    <BoardPad strikes look={awake(dropLook(jam))} onpress={press(() => board.drop())} />
  </div>
  <div class="group" role="group" aria-label="Styles">
    {#each jam.places as view, i (view.style)}
      <BoardPad
        strikes
        look={placeLook(view)}
        shortcut={`${i + 1}`}
        onpress={press(() => board.goTo(view.style))}
      />
    {/each}
    <BoardPad look={MORE_LOOK} opens="dialog" onpress={onmore} />
  </div>
</div>

<style>
  /* The place around it says how high a pad is, in `--high`, and how many lie beside each other, in `--pads`. */
  .board {
    display: grid;
    grid-auto-rows: 1fr;
    gap: calc(2.5 * var(--gap));
    height: 100%;
    /* It never scrolls, and two thumbs that slip apart would make the page larger. */
    touch-action: none;
  }
  .group {
    display: grid;
    grid-template-columns: repeat(var(--pads), minmax(0, 1fr));
    grid-auto-rows: var(--high);
    gap: var(--gap);
  }
</style>
