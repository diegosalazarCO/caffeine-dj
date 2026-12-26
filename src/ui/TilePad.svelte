<script lang="ts">
  import type { Tile } from './lib/moods.ts';
  import { JACK, JACK_BOX } from './lib/plug.ts';
  import { press } from './lib/press.ts';

  interface Props {
    tile: Tile;
    /** Above the name. Room for it is kept free. */
    small: string;
    /** What a screen reader says. */
    spoken: string;
    /** Plugged in: a jack plug on it, and a cable that leaves to the right. */
    on: boolean;
    /** Others are plugged in, and this one is not. */
    pale: boolean;
    /** There is nothing behind it. */
    none: boolean;
    /** It plays now. */
    here?: boolean;
    /** The key that does the same. */
    shortcut?: string;
    canPress: boolean;
    /** It acts as soon as a finger comes down. Not where a finger may want to scroll. */
    strikes?: boolean;
    onpress: () => void;
  }
  const {
    tile,
    small,
    spoken,
    on,
    pale,
    none,
    here = false,
    shortcut,
    canPress,
    strikes = false,
    onpress,
  }: Props = $props();

  /** Under a finger. A phone shows `:active` late, or not at all. */
  let held = $state(false);
  const letGo = () => (held = false);
  const pressing = press(
    () => canPress && onpress(),
    () => strikes,
  );
</script>

<svelte:window onpointerup={letGo} onpointercancel={letGo} />

<div class={['tile', { on, pale, none, here }]} style:--tile={tile.colour}>
  <!-- Not `disabled`: songs may arrive while the finger is on its way. -->
  <button
    class={{ held: held && canPress }}
    aria-pressed={on}
    aria-disabled={!canPress}
    aria-label={spoken}
    aria-keyshortcuts={shortcut}
    onpointerdown={({ button }) => (held = button === 0)}
    {@attach pressing}
  >
    <small class={{ count: /^\d/.test(small) }}>{small}</small>
    <span>{tile.label}</span>
    <svg viewBox="0 0 {JACK_BOX.width + 14} {JACK_BOX.height}" aria-hidden="true">
      <path d={JACK} transform="matrix(-1 0 0 1 {JACK_BOX.width + 0.5} 0)" />
      <rect x={JACK_BOX.width} width="14" height={JACK_BOX.height} />
    </svg>
  </button>
</div>

<style>
  /*
   * The grid around it says how large it is, in `--wide` and `--high`, and where it is: in which `--column` of how many
   * `--columns`. `--lead` is how thick the cable is that leaves to the right.
   *
   * The plug sits a little lower in each column, so that the cables of one row lie side by side.
   */
  .tile {
    --plug: max(14px, min(var(--wide) * 0.16, var(--high) * 0.22));
    /* What is free above the name. */
    --free: calc(var(--high) - var(--wide) * 0.3 - var(--plug) - 2px);
    /* On a pad that is wide and low nothing is free, and then all of them are at the top. */
    --lower: max(0px, min(var(--lead, 0px) * 1.6, var(--free) / (var(--columns) - 1)));
    --at: calc(var(--wide) * 0.06 + var(--column) * var(--lower));
    position: relative;
    height: 100%;
  }
  button {
    position: relative;
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    box-sizing: border-box;
    width: 100%;
    height: 100%;
    min-height: 0;
    overflow: hidden;
    padding: min(var(--wide) * 0.07, var(--high) * 0.14);
    border-radius: 8px;
    background: var(--tile);
    color: var(--on-tile);
    /* The longest name just fits. */
    font-size: var(--name, min(var(--wide) * 0.15, var(--high) * 0.28));
    font-weight: 700;
    line-height: 1;
    letter-spacing: -0.03em;
    white-space: nowrap;
    transition: scale 120ms ease-out;
  }
  /*
   * Not chosen: nearly the page, with grey words, and an edge in its own colour. Without the edge a dark slate is gone
   * on the drawer, which is as dark as that.
   */
  .pale button {
    background: color-mix(in srgb, var(--tile) 30%, var(--page));
    box-shadow: inset 0 0 0 1.5px var(--tile);
    color: var(--quiet);
    font-weight: 500;
  }
  .none:not(.on) button {
    background: var(--blank);
    box-shadow: inset 0 0 0 1.5px var(--rule);
    color: var(--on-blank);
    font-weight: 500;
  }
  /* Chosen: a thick orange line, as under a way to mix. A dark slate would not stand out by its colour. */
  .on button {
    box-shadow: inset 0 -4px 0 var(--cable);
  }
  .here button::after {
    content: '';
    position: absolute;
    inset: 0;
    border: 2.5px solid var(--on-tile);
    border-radius: inherit;
  }
  [aria-disabled='true'] {
    cursor: default;
  }
  .held {
    scale: 0.93;
    transition-duration: 0ms;
  }
  small {
    min-height: 1em;
    font-size: clamp(12px, 0.75em, 17px);
    font-weight: 400;
    letter-spacing: 0;
  }
  /* A number is set like the display of a machine, in the fixed digits that every device brings along. */
  .count {
    font-family: ui-monospace, 'SF Mono', Menlo, Consolas, monospace;
    font-size: clamp(11px, 0.68em, 15px);
  }

  svg {
    position: absolute;
    top: var(--at);
    right: 0;
    height: var(--plug);
    fill: currentColor;
    /* One pixel more than its own width, or the tip shows on pads that end between two pixels. */
    translate: calc(100% + 1px);
    transition: translate 160ms ease-out;
  }
  .on svg {
    translate: var(--tuck, 0);
  }
  /* It runs behind the pads on its right, to where the rest of the page takes it. */
  .tile::after {
    content: '';
    position: absolute;
    top: calc(var(--at) + (var(--plug) - var(--lead, 0px)) / 2);
    left: 100%;
    width: 100vw;
    height: var(--lead, 0px);
    background: var(--cable);
    scale: 0 1;
    transform-origin: left;
    transition: scale 200ms ease-out;
  }
  .on::after {
    scale: 1;
  }
  @media (prefers-reduced-motion: reduce) {
    button,
    svg,
    .tile::after {
      transition: none;
    }
  }
</style>
