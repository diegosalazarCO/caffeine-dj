<script lang="ts">
  import type { PadLook } from './lib/board.ts';
  import { JACK, JACK_BOX } from './lib/plug.ts';

  interface Props {
    look: PadLook;
    /** It acts as soon as a finger comes down, as a drum does. Not where a finger may want to scroll. */
    strikes?: boolean;
    /** Its name is that of a song, and may take two lines. */
    wraps?: boolean;
    /** The key that does the same. */
    shortcut?: string;
    /** Opens something. */
    opens?: 'dialog';
    onpress: () => void;
  }
  const { look, strikes = false, wraps = false, shortcut, opens, onpress }: Props = $props();

  /** Under a finger. A phone shows `:active` late, or not at all. */
  let held = $state(false);
  /** It acted when the finger came down, so the click that follows is not another press. */
  let struck = false;
  const letGo = () => (held = false);

  function onpointerdown({ button }: PointerEvent) {
    if (button !== 0) return;
    held = true;
    struck = strikes;
    if (strikes && look.canPress) onpress();
  }
  /** Of several fingers, a browser makes a click only of the first. A key or a screen reader makes nothing but a click. */
  function onclick({ detail }: MouseEvent) {
    const isSecond = struck && detail > 0;
    struck = false;
    if (look.canPress && !isSecond) onpress();
  }
</script>

<svelte:window onpointerup={letGo} onpointercancel={letGo} />

{#snippet face()}
  <small>{look.word}</small>
  <span class="name">{look.name}</span>
  {#if look.count !== null}<b>{look.count}</b>{/if}
  <svg viewBox="0 0 {JACK_BOX.width + 14} {JACK_BOX.height}" aria-hidden="true">
    <path d={JACK} transform="matrix(-1 0 0 1 {JACK_BOX.width + 0.5} 0)" />
    <rect x={JACK_BOX.width} width="14" height={JACK_BOX.height} />
  </svg>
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
        outlined: look.outlined,
        waits: look.waits,
        counts: look.count !== null,
      },
    ]}
    aria-pressed={look.pressed}
    aria-disabled={!look.canPress}
    aria-label={look.spoken}
    aria-keyshortcuts={shortcut}
    aria-haspopup={opens}
    {onpointerdown}
    {onclick}
  >
    <span class="face">{@render face()}</span>
    <!-- The same once more in colour. It is uncovered from the left, so every letter fits what is behind it. -->
    <span class={['face lit', { dark: look.tile?.dark }]} style:--lit={look.lit} aria-hidden="true">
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
    /* "Reggaeton" just fits. */
    font-size: min(17.5cqw, 30cqh, 26px);
    line-height: 1;
    white-space: nowrap;
    transition: scale 120ms ease-out;
  }
  .face {
    position: absolute;
    inset: 0;
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    padding: min(7.5cqw, 14cqh);
  }
  .blank {
    background: var(--blank);
    color: var(--quiet-on-blank);
  }
  .pale {
    background: color-mix(in srgb, var(--tile) 30%, var(--page));
  }
  .action {
    background: var(--line);
    color: var(--on-line);
  }
  .lit {
    background: var(--tile);
    color: var(--ink);
    clip-path: inset(0 calc(100% * (1 - var(--lit))) 0 0);
    transition:
      clip-path 160ms ease-out,
      background 160ms ease-out;
  }
  .dark {
    color: var(--page);
  }
  /* One step for each beat, so that the colour has arrived when the sound does. */
  :is(.comes, .goes) .lit {
    transition: clip-path var(--beat, 0.5s) linear;
  }

  .name {
    font-weight: 500;
    letter-spacing: -0.03em;
  }
  .lit .name,
  .action .name {
    font-weight: 700;
  }
  small {
    min-height: 1em;
    font-size: clamp(11px, 0.8em, 16px);
  }
  b {
    position: absolute;
    right: min(7.5cqw, 14cqh);
    bottom: min(6cqw, 12cqh);
    font-size: min(27cqw, 46cqh);
    line-height: 0.8;
    letter-spacing: -0.04em;
  }

  .wraps {
    font-size: clamp(13px, 9cqw, 16px);
    line-height: 1.05;
    white-space: normal;
    .face {
      padding: 7px 8px;
    }
    .name {
      display: -webkit-box;
      -webkit-box-orient: vertical;
      -webkit-line-clamp: 2;
      line-clamp: 2;
      overflow: hidden;
      margin-top: auto;
      overflow-wrap: anywhere;
      letter-spacing: -0.02em;
    }
    small:empty {
      display: none;
    }
  }

  /* Whatever the listener did has a plug in it. */
  svg {
    position: absolute;
    top: min(7.5cqw, 14cqh);
    right: 0;
    height: min(12cqw, 24cqh, 18px);
    fill: currentColor;
    /* One pixel more than its own width, or the tip shows on pads that end between two pixels. */
    translate: calc(100% + 1px);
    transition: translate 160ms ease-out;
  }
  .plugged:not(.counts) svg {
    translate: 0;
  }
  /* Beside the longest word there is room for the metal only, and on the smallest pads for its tip. */
  @container (max-width: 120px) {
    .plugged:not(.counts) svg {
      translate: 28%;
    }
  }
  @container (max-width: 74px) {
    .plugged:not(.counts) svg {
      translate: 56%;
    }
  }

  .outlined::after {
    content: '';
    position: absolute;
    inset: 0;
    border: 2px solid var(--ink);
    border-radius: inherit;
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
    svg,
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
