<script lang="ts">
  import { MOODS, type Mood } from '../core/mood.ts';
  import { TILES, toggled } from './lib/moods.ts';
  import { JACK, JACK_BOX } from './lib/plug.ts';
  import { grouped, songs } from './lib/words.ts';

  interface Props {
    /** The tiles there are. */
    moods?: readonly Mood[];
    chosen: readonly Mood[];
    /** How many songs each mood has. Null until the library is there. */
    counts: ReadonlyMap<Mood, number> | null;
    /** The Mac has not heard every song yet, so a mood without songs may still get some. */
    listening?: boolean;
    /** All of them beside each other. */
    inOneRow?: boolean;
    onchoose: (moods: Mood[]) => void;
  }
  const {
    moods = MOODS,
    chosen,
    counts,
    listening = false,
    inOneRow = false,
    onchoose,
  }: Props = $props();

  /** Under a finger. A phone shows `:active` late, or not at all. */
  let held = $state<Mood | null>(null);
  const letGo = () => (held = null);

  /** Three columns on a phone held upright, and two rows where there is more room. */
  const blanks = $derived([
    { threes: moods.length % 3 > 0, twos: moods.length % 2 > 0 },
    { threes: moods.length % 3 === 1 },
  ]);
</script>

<svelte:window onpointerup={letGo} onpointercancel={letGo} />

<div
  class={['pads', { choosing: chosen.length, row: inOneRow }]}
  role="group"
  aria-label="Moods"
  style:--count={moods.length}
>
  {#each moods as mood, i (mood)}
    {const { label, colour, dark } = TILES[mood]}
    {const count = $derived(counts?.get(mood) ?? 0)}
    {const on = $derived(chosen.includes(mood))}
    {const none = $derived(counts !== null && !count)}
    {const counted = $derived(counts !== null && !(none && listening))}
    <div class={['slot', { on, dark, none }]} style:--i={i} style:--tile={colour}>
      <!-- Not `disabled`: songs may arrive while the finger is on its way. -->
      <button
        class={{ held: held === mood && (on || !none) }}
        aria-pressed={on}
        aria-disabled={none && !on}
        aria-label="{label}{counted ? `, ${songs(count)}` : ''}"
        onpointerdown={() => (held = mood)}
        onclick={() => (on || !none) && onchoose(toggled(chosen, mood))}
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
    {#each blanks as inRowsOf, i (i)}<i class={inRowsOf}></i>{/each}
  {/if}
</div>

<style>
  /*
   * The place around it says how much room there is, in `--across` and `--down`. Nothing in here depends on
   * a text, so no pad moves while songs arrive. `--lead` is how thick the cables are that leave to the right.
   */
  .pads {
    --columns: 3;
    --gap: 6px;
    --rows: round(up, var(--count) / var(--columns), 1);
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
    --at: calc(var(--wide) * 0.06 + mod(var(--i), var(--columns)) * var(--lower));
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
      --columns: round(up, var(--count) / 2, 1);
      --gap: 10px;
    }
    .threes {
      display: none;
    }
    .twos {
      display: block;
    }
  }
  .row {
    --columns: var(--count);
    --gap: 6px;
  }
  @media (prefers-reduced-motion: reduce) {
    button,
    svg,
    .slot::after {
      transition: none;
    }
  }
</style>
