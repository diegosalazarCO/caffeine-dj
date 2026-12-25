<script lang="ts">
  import type { NextView } from '../app/jam-view.ts';
  import type { Part } from '../core/jam/loops.ts';
  import BoardPad from './BoardPad.svelte';
  import { cardLook } from './lib/board.ts';
  import { JACK, JACK_BOX } from './lib/plug.ts';
  import { press } from './lib/press.ts';

  interface Props {
    next: NextView;
    /** Another one, or back to the one before. */
    onbrowse: (step: 1 | -1) => void;
    /** Another song for one part. */
    onswap: (part: Part) => void;
    /** Brings it in soon. Without it, something else on the page starts the music. */
    onmix?: () => void;
    canMix?: boolean;
  }
  const { next, onbrowse, onswap, onmix, canMix = false }: Props = $props();

  /** Of the plug, behind its metal. */
  const GRIP = 18;

  const look = $derived(cardLook(next));
  const steps = $derived([
    { by: -1, can: next.canGoBack, spoken: 'Back to the one before', path: 'M10 3 5 8l5 5' },
    { by: 1, can: next.canGoOn, spoken: 'Another one', path: 'M6 3l5 5-5 5' },
  ] as const);
</script>

<!-- What comes next: which genre, when, and with which songs. A tap on a song takes another one. -->
<div class="room">
  <div
    class={['card', { dark: look.tile.dark, mine: next.mine }]}
    role="group"
    aria-label="Next{next.mine ? ', your choice' : ''}"
    style:--tile={look.tile.colour}
  >
    <!-- As everywhere: what the listener chose is plugged in. -->
    <svg class="plug" viewBox="0 0 {JACK_BOX.width + GRIP} {JACK_BOX.height}" aria-hidden="true">
      <path d={JACK} transform="matrix(-1 0 0 1 {JACK_BOX.width} 0)" />
      <rect x={JACK_BOX.width - 0.5} width={GRIP} height={JACK_BOX.height} rx="3" />
    </svg>
    <div class="top">
      <div class="words">
        <p class={{ waits: look.waits, turns: look.tempo }}>
          <span>{look.lead}</span>{look.when}{#if look.tempo}, <b>{look.tempo}</b>{/if}
        </p>
        <h2>{look.tile.label}</h2>
      </div>
      {#each steps as { by, can, spoken, path } (by)}
        <button
          class="step"
          aria-label={spoken}
          aria-disabled={!can}
          {@attach press(() => can && onbrowse(by))}
        >
          <svg viewBox="0 0 16 16" aria-hidden="true"><path d={path} /></svg>
        </button>
      {/each}
      {#if onmix}
        <button
          class="mix"
          disabled={!canMix}
          aria-keyshortcuts="N"
          {@attach press(() => canMix && onmix())}
        >
          Mix now
        </button>
      {/if}
    </div>
    <p class="songs">{look.songs}</p>
    <div class="parts">
      {#each look.parts as part (part.part)}
        <BoardPad strikes wraps look={part} onpress={() => onswap(part.part)} />
      {/each}
    </div>
  </div>
</div>

<style>
  .room {
    container-type: inline-size;
    height: 100%;
  }
  /* The place around it says how high a song is, in `--song`. */
  .card {
    --on: var(--ink);
    --under: var(--page);
    position: relative;
    box-sizing: border-box;
    display: grid;
    grid-template: clamp(44px, 8cqi, 56px) var(--song, minmax(0, 1fr)) / minmax(0, 1fr);
    gap: var(--gap);
    height: 100%;
    padding: 6px;
    border-radius: 12px;
    background: var(--tile);
    color: var(--on);
    transition: background 160ms ease-out;
  }
  .dark {
    --on: var(--page);
    --under: var(--ink);
  }
  .top {
    display: flex;
    gap: var(--gap);
  }
  .words {
    flex: 1;
    align-self: center;
    min-width: 0;
    padding-left: 5px;
    white-space: nowrap;
  }
  .words p {
    font-size: 13px;
    line-height: 1.1;
    letter-spacing: -0.02em;
  }
  .words p::first-letter {
    text-transform: uppercase;
  }
  h2 {
    font-size: clamp(20px, 6.6cqi, 36px);
    font-weight: 700;
    line-height: 1;
    letter-spacing: -0.03em;
  }
  .waits {
    animation: wait 900ms ease-in-out infinite alternate;
  }
  @keyframes wait {
    to {
      opacity: 0.35;
    }
  }

  button {
    min-height: 0;
    border-radius: 8px;
  }
  .step {
    display: grid;
    place-content: center;
    width: 44px;
    background: color-mix(in srgb, var(--tile) 30%, var(--page));
    color: var(--ink);
  }
  .step svg {
    width: 20px;
    fill: none;
    stroke: currentColor;
    stroke-width: 2.5;
  }
  .step[aria-disabled='true'] svg {
    opacity: 0.3;
  }
  .mix {
    padding: 0 12px;
    background: var(--on);
    color: var(--under);
    font-weight: 700;
    white-space: nowrap;
  }
  .mix:disabled {
    opacity: 0.55;
  }
  .step[aria-disabled='true'],
  .mix:disabled {
    cursor: default;
  }
  button:enabled:not([aria-disabled='true']):active {
    scale: 0.93;
  }
  button:focus-visible {
    outline-color: var(--on);
    outline-offset: 1px;
  }

  .parts {
    display: grid;
    grid: repeat(2, minmax(0, 1fr)) / repeat(3, minmax(0, 1fr));
    gap: var(--gap);
  }
  .songs {
    display: none;
  }
  /* On a narrow card the last button has two short lines, so that the name of the genre and a new tempo have room. */
  @container (max-width: 345px) {
    .mix {
      width: 46px;
      padding: 0;
      font-size: 15px;
      line-height: 1;
      text-align: center;
      white-space: normal;
    }
  }
  /* On the narrowest ones the first word goes for a new tempo. The card is called that anyway. */
  @container (max-width: 310px) {
    .words .turns {
      font-size: min(13px, 4.35cqi);
      letter-spacing: -0.045em;
    }
    .turns span {
      display: none;
    }
  }
  /* Before the start, where the genres leave no room for six parts. See `JamStart.svelte`. */
  @container start ((max-width: 519px) and (max-height: 305px)) or ((max-width: 311px) and (max-height: 354px)) or ((min-width: 520px) and (max-height: 159px)) {
    .parts {
      display: none;
    }
    .songs {
      display: -webkit-box;
      -webkit-box-orient: vertical;
      -webkit-line-clamp: 2;
      line-clamp: 2;
      overflow: hidden;
      align-self: center;
      padding-left: 5px;
      font-size: 14px;
      line-height: 1.1;
    }
  }
  @container start (max-width: 519px) or (max-height: 94px) {
    .songs {
      -webkit-line-clamp: 1;
      line-clamp: 1;
    }
  }
  /* A small phone held sideways, where the genres need the width: the arrows stand below the name. */
  @container start (min-width: 552px) and (max-width: 651px) and (max-height: 159px) {
    .card {
      grid-template-rows: auto;
    }
    .top {
      flex-wrap: wrap;
    }
    .words {
      flex-basis: 100%;
    }
    h2 {
      font-size: min(20px, 17cqi);
    }
    .step {
      flex: 1;
      height: 44px;
    }
    .songs {
      display: none;
    }
  }

  @media (max-height: 360px) {
    .card {
      padding: 4px 6px;
    }
  }

  .plug {
    position: absolute;
    top: 21px;
    left: 100%;
    height: 14px;
    fill: var(--blue);
    clip-path: inset(0 100% 0 0);
    transition: clip-path 160ms ease-out;
  }
  .mine .plug {
    clip-path: none;
  }
  @media (prefers-reduced-motion: reduce) {
    .card,
    .plug {
      transition: none;
    }
    .waits {
      animation: none;
    }
  }
</style>
