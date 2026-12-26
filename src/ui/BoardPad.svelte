<script lang="ts">
  import type { PadLook } from './lib/board.ts';
  import { JACK, JACK_BOX } from './lib/plug.ts';
  import { press } from './lib/press.ts';

  interface Props {
    look: PadLook;
    /** It acts as soon as a finger comes down. Not where a finger may want to scroll. */
    strikes?: boolean;
    /** Its name is that of a song. It stands below the small word, and takes two lines. */
    wraps?: boolean;
    /** Opens something. */
    opens?: 'dialog';
    /** The key that does the same. */
    shortcut?: string;
    onpress: () => void;
  }
  const { look, strikes = false, wraps = false, opens, shortcut, onpress }: Props = $props();

  /** Under a finger. A phone shows `:active` late, or not at all. */
  let held = $state(false);
  const letGo = () => (held = false);
  const pressing = press(
    () => look.canPress && onpress(),
    () => strikes,
  );
</script>

<svelte:window onpointerup={letGo} onpointercancel={letGo} />

{#snippet face()}
  <span class="name">{look.name}</span>
  <small>{look.word}</small>
  {#if look.count !== null}<b>{look.count}</b>{/if}
  <svg class="jack" viewBox="0 0 {JACK_BOX.width + 14} {JACK_BOX.height}" aria-hidden="true">
    <path d={JACK} transform="matrix(-1 0 0 1 {JACK_BOX.width + 0.5} 0)" />
    <rect x={JACK_BOX.width} width="14" height={JACK_BOX.height} />
  </svg>
  {#if look.swaps}
    <svg class="swap" viewBox="0 0 16 12" aria-hidden="true">
      <path d="M1 3.5h12M10 .5l3 3-3 3M15 8.5H3M6 5.5l-3 3 3 3" />
    </svg>
  {/if}
{/snippet}

<div class="pad" style:--tile={look.tile?.colour}>
  <button
    class={[
      look.ground,
      {
        held: held && look.canPress,
        wraps,
        comes: look.moves === 'in',
        goes: look.moves === 'out',
        plugged: look.plugged,
        waits: look.waits,
        counts: look.count !== null,
      },
    ]}
    aria-pressed={look.pressed}
    aria-disabled={!look.canPress}
    aria-label={look.spoken}
    aria-haspopup={opens}
    aria-keyshortcuts={shortcut}
    onpointerdown={({ button }) => (held = button === 0)}
    {@attach pressing}
  >
    <span class="face">{@render face()}</span>
    <!-- The same once more in colour. It is uncovered from the left, so every letter fits what is behind it. -->
    <span
      class={['face lit', { inverse: look.tile?.inverse }]}
      style:--lit={look.lit}
      aria-hidden="true"
    >
      {@render face()}
    </span>
  </button>
</div>

<style>
  .pad {
    container-type: size;
    min-width: 0;
  }
  button {
    position: relative;
    display: block;
    width: 100%;
    height: 100%;
    min-height: 0;
    overflow: hidden;
    border-radius: 8px;
    font-size: clamp(13px, min(17cqw, 28cqh), 20px);
    line-height: 1;
    transition: scale 120ms ease-out;
  }
  .face {
    --pad: clamp(4px, 9cqh, 9px);
    position: absolute;
    inset: 0;
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    padding: var(--pad) min(7cqw, 9px);
  }
  .blank {
    background: var(--blank);
    box-shadow: inset 0 0 0 1.5px var(--rule);
    color: var(--on-blank);
  }
  /* With an edge in its own colour, as a mood that is not chosen: without it a dark slate is gone on the drawer. */
  .pale {
    background: color-mix(in srgb, var(--tile) 30%, var(--page));
    box-shadow: inset 0 0 0 1.5px var(--tile);
    color: var(--on-tile);
  }
  .action {
    background: var(--cable);
    color: var(--on-cable);
  }
  .lit {
    background: var(--tile);
    color: var(--on-tile);
    clip-path: inset(0 calc(100% * (1 - var(--lit))) 0 0);
    transition:
      clip-path 160ms ease-out,
      background 160ms ease-out;
  }
  .inverse {
    color: var(--page);
  }
  /* One step for each beat, so that the colour has arrived when the sound does. */
  :is(.comes, .goes) .lit {
    transition: clip-path var(--beat, 0.5s) linear;
  }

  .name {
    font-weight: 700;
    letter-spacing: -0.03em;
    white-space: nowrap;
  }
  /* The song takes a second line where there is room for it. */
  small,
  .wraps .name {
    display: -webkit-box;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 2;
    line-clamp: 2;
    overflow: hidden;
    overflow-wrap: anywhere;
    white-space: normal;
    letter-spacing: -0.02em;
  }
  small {
    font-size: clamp(11px, 0.78em, 15px);
    line-height: 1.08;
  }
  b {
    position: absolute;
    top: calc(var(--pad) - 1px);
    right: min(7cqw, 9px);
    font-size: 1.5em;
    line-height: 0.8;
    letter-spacing: -0.04em;
  }

  .wraps {
    font-size: clamp(13px, 9cqw, 16px);
    .name {
      font-weight: 500;
      line-height: 1.05;
    }
    .lit .name {
      font-weight: 700;
    }
    small {
      order: -1;
      display: block;
      min-height: 1.08em;
      font-size: clamp(11px, 0.85em, 13px);
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    small:has(~ .swap) {
      max-width: calc(100% - 15px);
    }
  }
  /* A phone held sideways has the height for one. */
  @container (max-height: 48px) {
    .wraps .name {
      display: block;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
  }

  /* Whatever the listener did has a plug in it. */
  .jack {
    position: absolute;
    top: var(--pad);
    right: 0;
    height: min(12cqw, 24cqh, 16px);
    fill: currentColor;
    /* One pixel more than its own width, or the tip shows on pads that end between two pixels. */
    translate: calc(100% + 1px);
    transition: translate 160ms ease-out;
  }
  .plugged:not(.counts) .jack {
    translate: 0;
  }
  /* Beside the longest name there is room for the metal only, and on the smallest pads for its tip. */
  @container (max-width: 120px) {
    .plugged:not(.counts) .jack {
      translate: 28%;
    }
  }
  @container (max-width: 74px) {
    .plugged:not(.counts) .jack {
      translate: 56%;
    }
  }
  /* Where not even that could be made out. */
  @container (max-width: 56px) {
    .jack {
      display: none;
    }
  }
  /* Beside "Bass & chords". */
  @container (max-width: 95px) {
    .wraps {
      small:has(~ .swap) {
        max-width: calc(100% - 10px);
        letter-spacing: -0.045em;
      }
      .swap {
        width: 10px;
      }
    }
  }
  .swap {
    position: absolute;
    top: calc(var(--pad) + 1px);
    right: min(7cqw, 9px);
    width: 14px;
    fill: none;
    stroke: currentColor;
    stroke-width: 1.5;
  }
  /* There the longest name needs all the room. */
  @container (max-width: 84px) {
    .wraps {
      small:has(~ .swap) {
        max-width: none;
      }
      .swap {
        display: none;
      }
    }
  }

  [aria-disabled='true'] {
    cursor: default;
  }
  .held {
    scale: 0.93;
    transition-duration: 0ms;
  }
  .waits small {
    animation: wait 900ms ease-in-out infinite alternate;
  }
  @keyframes wait {
    to {
      opacity: 0.35;
    }
  }
  button:focus-visible {
    outline-offset: 2px;
  }
  @media (prefers-reduced-motion: reduce) {
    button,
    .jack,
    .lit,
    :is(.comes, .goes) .lit {
      transition: none;
    }
    /* The numbers stay, and the colour is all there or not at all. */
    .comes .lit {
      clip-path: inset(0 100% 0 0);
    }
    .goes .lit {
      clip-path: none;
    }
    .waits small {
      animation: none;
    }
  }
</style>
