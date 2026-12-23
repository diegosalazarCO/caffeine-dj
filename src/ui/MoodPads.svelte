<script lang="ts">
  import type { SessionView } from '../app/view.ts';
  import { toggledSection, type Wish } from '../core/wish.ts';
  import { MOODS, type Mood } from '../core/mood.ts';
  import { SECTION_TILE, TILES, toggled, type Tile } from './lib/moods.ts';
  import { JACK, JACK_BOX } from './lib/plug.ts';
  import { grouped, songs } from './lib/words.ts';

  interface Props {
    view: SessionView;
    /** The moods there are. */
    moods?: readonly Mood[];
    /** The library is not there yet, so nobody knows how many songs a mood has. */
    opening?: boolean;
    /** The Mac has not heard every song yet, so a mood without songs may still get some. */
    listening?: boolean;
    /** All of them beside each other. */
    inOneRow?: boolean;
    onwish: (change: Partial<Wish>) => void;
  }
  const {
    view,
    moods = MOODS,
    opening = false,
    listening = false,
    inOneRow = false,
    onwish,
  }: Props = $props();

  const wish = $derived(view.wish);
  const counts = $derived(view.moods);
  const hasSection = $derived(view.section !== null);
  const sectionOn = $derived(view.section?.on ?? false);
  const sectionSongs = $derived(view.section?.songs ?? 0);

  interface Pad extends Tile {
    readonly on: boolean;
    readonly count: number;
    /** What a press wishes for. */
    readonly change: () => Partial<Wish>;
    /** Not a mood: all of them are made of its songs while it is on. */
    readonly isSection?: true;
  }
  const pads = $derived<Pad[]>([
    ...moods.map((mood) => ({
      ...TILES[mood],
      on: wish.moods.includes(mood),
      count: counts.get(mood) ?? 0,
      change: () => ({ moods: toggled(wish.moods, mood) }),
    })),
    ...(hasSection
      ? [
          {
            ...SECTION_TILE,
            on: sectionOn,
            count: sectionSongs,
            change: () => toggledSection(wish),
            isSection: true as const,
          },
        ]
      : []),
  ]);

  /** Under a finger. A phone shows `:active` late, or not at all. */
  let held = $state<string | null>(null);
  const letGo = () => (held = null);

  /** What the moods leave free in the last row: three columns on a phone held upright, two rows elsewhere. */
  const free = $derived({ threes: (3 - (moods.length % 3)) % 3, twos: moods.length % 2 });
  /** The section fills that row on a phone, and has one of its own when there is no room in it. */
  const wide = $derived(hasSection ? free.threes || 3 : 0);
</script>

<svelte:window onpointerup={letGo} onpointercancel={letGo} />

<div
  class={['pads', { choosing: wish.moods.length, row: inOneRow }]}
  role="group"
  aria-label="Moods"
  style:--count={moods.length}
  style:--wider={wide}
  style:--beside={hasSection ? 1 : 0}
>
  {#each pads as { label, colour, dark, on, count, change, isSection }, i (label)}
    {const none = $derived(!opening && !count)}
    <!-- The section has switches of its own, which can be reached only while it is on. -->
    {const canPress = $derived(on || !none || isSection)}
    {const counted = $derived(!opening && !(none && listening))}
    <div
      class={['slot', { on, dark, none, section: isSection }]}
      style:--i={i}
      style:--tile={colour}
    >
      <!-- Not `disabled`: songs may arrive while the finger is on its way. -->
      <button
        class={{ held: held === label && canPress }}
        aria-pressed={on}
        aria-disabled={!canPress}
        aria-label="{label}{counted ? `, ${songs(count)}` : ''}"
        onpointerdown={() => (held = label)}
        onclick={() => canPress && onwish(change())}
      >
        <small>
          {#if counted}{count ? grouped(count) : 'None'}{/if}
        </small>
        <span>{label}</span>
        <svg viewBox="0 0 {JACK_BOX.width + 14} {JACK_BOX.height}" aria-hidden="true">
          <path d={JACK} transform="matrix(-1 0 0 1 {JACK_BOX.width + 0.5} 0)" />
          <rect x={JACK_BOX.width} width="14" height={JACK_BOX.height} />
        </svg>
      </button>
    </div>
  {/each}
  {#if !inOneRow}
    <!-- Pads without a name, as on the real thing, so that the last row has no hole. -->
    {#each { length: 2 }, i}
      <i class={{ threes: !hasSection && i < free.threes, twos: i < free.twos }}></i>
    {/each}
  {/if}
</div>

<style>
  /*
   * The place around it says how much room there is, in `--across` and `--down`. Nothing in here depends on
   * a text, so no pad moves while songs arrive. `--lead` is how thick the cables are that leave to the right.
   */
  .pads {
    /* How many moods lie beside each other, and how many pads. */
    --moods: 3;
    --columns: var(--moods);
    --gap: 6px;
    --rows: round(up, (var(--count) + var(--wider)) / 3, 1);
    --wide: min((var(--across) + var(--gap)) / var(--columns) - var(--gap), 240px);
    --high: min((var(--down) + var(--gap)) / var(--rows) - var(--gap), var(--wide));
    display: grid;
    grid-template-columns: repeat(auto-fill, calc(var(--wide)));
    grid-auto-rows: calc(var(--high));
    gap: var(--gap);
    width: calc((var(--wide) + var(--gap)) * var(--columns) - var(--gap) + 1px);
  }
  .slot,
  i {
    position: relative;
    min-width: 0;
  }
  button,
  i {
    border-radius: 8px;
    background: #dcdad0;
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
    background: var(--tile);
    color: var(--ink);
    /* The longest name just fits. */
    font-size: min(var(--wide) * 0.15, var(--high) * 0.28);
    font-weight: 700;
    line-height: 1;
    letter-spacing: -0.03em;
    white-space: nowrap;
    transition: scale 120ms ease-out;
  }
  .dark button {
    color: var(--page);
  }
  /* Everything plays until something is chosen. Then only what is chosen keeps its colour. */
  .choosing .slot:not(.on) button {
    background: color-mix(in srgb, var(--tile) 30%, var(--page));
    color: var(--ink);
    font-weight: 500;
  }
  .none:not(.on) button,
  .choosing .none:not(.on) button {
    background: #dcdad0;
    color: #4c636e;
    font-weight: 500;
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

  /* The plug sits a little lower in each column, so that the cables of one row lie side by side. */
  .slot {
    --plug: max(14px, min(var(--wide) * 0.16, var(--high) * 0.22));
    /* What is free above the name. */
    --free: calc(var(--high) - var(--wide) * 0.3 - var(--plug) - 2px);
    --lower: min(var(--lead, 0px) * 1.6, var(--free) / (var(--columns) - 1));
    --column: mod(var(--i), var(--moods));
    --at: calc(var(--wide) * 0.06 + var(--column) * var(--lower));
  }
  /* As large as two pads, because it is not one more mood: it decides what all of them are made of. */
  .section {
    grid-column: span var(--wider);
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
    translate: 0;
  }
  /* It runs behind the pads on its right, to where the rest of the page takes it. */
  .slot::after {
    content: '';
    position: absolute;
    top: calc(var(--at) + (var(--plug) - var(--lead, 0px)) / 2);
    left: 100%;
    width: 100vw;
    height: var(--lead, 0px);
    background: var(--blue);
    scale: 0 1;
    transform-origin: left;
    transition: scale 200ms ease-out;
  }
  .on::after {
    scale: 1;
  }

  i {
    display: none;
  }
  .threes {
    display: block;
  }
  @media (min-width: 700px), (orientation: landscape) {
    .pads {
      --moods: round(up, var(--count) / 2, 1);
      --columns: calc(var(--moods) + var(--beside));
      --rows: 2;
      --gap: 10px;
    }
    .section {
      --column: var(--moods);
      grid-area: 1 / -2 / span 2 / -1;
    }
    .threes {
      display: none;
    }
    .twos {
      display: block;
    }
  }
  .row {
    --moods: var(--count);
    --rows: 1;
    --gap: 6px;
  }
  .row .section {
    grid-area: auto;
  }
  @media (prefers-reduced-motion: reduce) {
    button,
    svg,
    .slot::after {
      transition: none;
    }
  }
</style>
