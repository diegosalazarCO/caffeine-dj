<script lang="ts">
  import { onDestroy } from 'svelte';
  import { backOut } from 'svelte/easing';
  import { Tween } from 'svelte/motion';
  import { motion } from './lib/motion.ts';
  import {
    cablePath,
    describeEffects,
    effectsAt,
    endsPath,
    MIDDLE,
    nameEffect,
    pointAt,
    positionAt,
    positionForKeys,
    type PadPosition,
  } from './lib/pad.ts';

  interface Props {
    enabled: boolean;
    /** The effect stays when the finger goes. */
    keep: boolean;
    /** What to do now. It stands where the pad explains itself. */
    advice: string | null;
    /** Something else to try first. It stands in the place of the words about this pad. */
    first?: string | null;
    /** Not there at all where it would be too low for a thumb. Its words still are. */
    optional?: boolean;
    /** Its words stand at the lower edge, and not right below the handle, where a foot of the figure is. */
    hintsBelow: boolean;
    onmove: (x: number, y: number) => void;
    onrelease: () => void;
  }
  const {
    enabled,
    keep,
    advice,
    first = null,
    optional = false,
    hintsBelow,
    onmove,
    onrelease,
  }: Props = $props();

  let width = $state(0);
  let height = $state(0);
  let finger = $state<number | null>(null);
  let keys = $state.raw<ReadonlySet<string>>(new Set());
  /** An effect is on, whether or not a finger is there. */
  let active = $state(false);
  let known = $state(false);

  let position = $state.raw(MIDDLE);
  /** Behind `position` for a moment, on its way home. */
  const handle = new Tween<PadPosition>(MIDDLE);
  const at = $derived(pointAt(handle.current, { width, height }));
  const effects = $derived(effectsAt(position));
  const touched = $derived(finger !== null || keys.size > 0);

  function moveTo(to: PadPosition, duration: number) {
    known = true;
    active = true;
    position = to;
    void handle.set(to, motion({ duration }));
    onmove(to.x, to.y);
  }

  function goHome() {
    active = false;
    position = MIDDLE;
    void handle.set(MIDDLE, motion({ duration: 420, easing: backOut }));
    onrelease();
  }

  function letGo() {
    finger = null;
    keys = new Set();
    if (active && !keep) goHome();
  }

  $effect(() => {
    if (!enabled && touched) letGo();
  });
  $effect(() => {
    if (!keep && active && !touched) goHome();
  });

  // Whatever comes after this pad starts with a clean sound.
  onDestroy(() => active && onrelease());

  function follow(event: PointerEvent & { currentTarget: HTMLElement }) {
    const { left, top } = event.currentTarget.getBoundingClientRect();
    moveTo(positionAt({ x: event.clientX - left, y: event.clientY - top }, { width, height }), 0);
  }

  function onpointerdown(event: PointerEvent & { currentTarget: HTMLElement }) {
    if (!enabled || finger !== null || event.button !== 0) return;
    finger = event.pointerId;
    event.currentTarget.setPointerCapture(finger);
    follow(event);
  }

  function onpointermove(event: PointerEvent & { currentTarget: HTMLElement }) {
    if (event.pointerId === finger) follow(event);
  }

  function onpointerend(event: PointerEvent) {
    if (event.pointerId === finger) letGo();
  }

  function onkeydown(event: KeyboardEvent) {
    if (!event.key.startsWith('Arrow') || !enabled) return;
    event.preventDefault();
    if (event.repeat) return;
    keys = new Set([...keys, event.key]);
    moveTo(positionForKeys(keys), 150);
  }

  function onkeyup(event: KeyboardEvent) {
    if (!keys.has(event.key)) return;
    const left = new Set(keys);
    left.delete(event.key);
    if (!left.size) return letGo();
    keys = left;
    moveTo(positionForKeys(keys), 150);
  }
</script>

<svelte:window onblur={letGo} />
<svelte:document onvisibilitychange={letGo} />

<div
  class={['pad', { touched, enabled, optional }]}
  role="slider"
  tabindex="0"
  aria-label="Change the sound: drag, or hold the arrow keys"
  aria-valuemin={-100}
  aria-valuemax={100}
  aria-valuenow={Math.round(position.x * 100)}
  aria-valuetext={describeEffects(effects)}
  aria-disabled={!enabled}
  bind:clientWidth={width}
  bind:clientHeight={height}
  {onpointerdown}
  {onpointermove}
  onpointerup={onpointerend}
  onpointercancel={onpointerend}
  onlostpointercapture={onpointerend}
  {onkeydown}
  {onkeyup}
  onblur={letGo}
>
  <svg {width} {height} aria-hidden="true">
    <clipPath id="pad"><rect {width} {height} /></clipPath>
    <g class="space" clip-path="url(#pad)">
      {#each effects as { side, amount } (side)}
        <path
          d={cablePath(side, at, { width, height })}
          stroke-width={amount && 7.5 + 11 * amount}
        />
      {/each}
      <circle cx={at.x} cy={at.y} r="17" />
    </g>
    {#each effects as { side, amount } (side)}
      <path d={cablePath(side, at, { width, height })} stroke-width={1.5 + 11 * amount} />
    {/each}
    <path class="ends" d={endsPath({ width, height })} />
    <circle class="ring" cx={at.x} cy={at.y} r="44" />
    <circle cx={at.x} cy={at.y} r="11" />
  </svg>
  {#each effects as effect (effect.side)}
    <span class={['clear', effect.side, { on: effect.amount }]}>{nameEffect(effect)}</span>
  {/each}
</div>

<div class={['corner', { low: hintsBelow }]}>
  <div role="status">
    {#if advice}<p>{advice}</p>{/if}
  </div>
  {#if first && !advice}
    <p>{first}</p>
  {:else if !known && !advice}
    <p class="own">Press and drag to change the sound.</p>
    <p class="own">Let go, and it is back to normal.</p>
  {/if}
</div>

<style>
  .pad {
    position: relative;
    grid-area: 1 / 1;
    justify-self: center;
    width: 100%;
    max-width: 880px;
    min-height: 0;
    touch-action: none;
  }
  .enabled {
    cursor: grab;
  }
  .touched {
    cursor: grabbing;
  }
  svg {
    position: absolute;
    overflow: visible;
    fill: none;
    stroke: var(--cable);
  }
  .ends {
    stroke-width: 5;
  }
  circle {
    fill: var(--cable);
    stroke: none;
  }
  /* Keeps the figure away from the cables and the handle that stand in front of it. */
  .space {
    stroke: var(--rim);
    circle {
      fill: var(--rim);
    }
  }
  .ring {
    fill: none;
    stroke: var(--cable);
    stroke-width: 3;
    opacity: 0;
  }
  .touched .ring {
    opacity: 1;
  }

  /* Tags on the cables, which may run behind them. */
  span {
    position: absolute;
    padding: 0 4px;
    color: var(--quiet);
  }
  .on {
    color: var(--ink);
    font-weight: 700;
  }
  .left {
    left: 0;
    bottom: calc(50% + 10px);
  }
  .right {
    right: 0;
    bottom: calc(50% + 10px);
  }
  .top {
    top: 0;
    right: calc(50% + 14px);
  }
  .bottom {
    bottom: 0;
    right: calc(50% + 14px);
  }
  /* The smallest room has space for the names of the effects only, on both sides of the cable. */
  @container (max-height: 40px) {
    .bottom {
      right: auto;
      left: calc(50% + 14px);
    }
  }

  /*
   * The corner below and to the right of the handle, which the figure leaves free. Words that need more
   * room than it has grow upwards, and not over the buttons below. See `.centre` in App.svelte: this is
   * about the height of the room, not of the screen.
   */
  .corner {
    position: relative;
    grid-area: 1 / 1;
    align-self: end;
    justify-self: start;
    min-height: calc(50% - 18px);
    max-width: 24em;
    margin-left: calc(50% + 14px);
    pointer-events: none;
  }
  .corner.low {
    min-height: 0;
  }
  p {
    width: fit-content;
    padding: 0 4px;
    /* A box, and not `clear`: in a low room they lie on the cables and names of the pad. */
    background: var(--page);
    text-wrap: balance;
  }
  @container (max-height: 260px) {
    .corner {
      font-size: 15px;
    }
  }
  @container (max-height: 99px) {
    .optional {
      display: none;
      ~ .corner {
        align-self: center;
        max-width: 17em;
        min-height: 0;
        margin: 0 0 0 -4px;
        .own {
          display: none;
        }
      }
    }
  }
  /* Two lines at most, and the smallest phone is not wide. */
  @container (max-height: 45px) {
    .optional ~ .corner {
      font-size: 14px;
    }
  }
  /* Room for three lines, and the first sentence is the one that counts. */
  @container (max-height: 130px) {
    .optional ~ .corner .own + .own {
      display: none;
    }
    /* What to do about a lost Mac takes five on the smallest phone. */
    .optional:has(~ .corner [role='status'] p) .right {
      visibility: hidden;
    }
  }
  /* On a narrow phone the words to try first take four lines, up to the name on the right. */
  @container (max-height: 130px) and (max-width: 319px) {
    .optional:has(~ .corner > p:not(.own)) .right {
      visibility: hidden;
    }
  }
  /* Here they take many lines, so they may stand closer to the edge of the screen. */
  @container (max-height: 260px) and (max-width: 540px) {
    .corner {
      min-height: calc(50% - 10px);
      margin-right: -14px;
    }
  }
  /* A small phone held sideways. */
  @container (max-height: 120px) {
    .corner {
      min-height: 0;
    }
    p {
      line-height: 1.15;
    }
  }
  @container (max-height: 60px) {
    .corner:has([role='status'] p) {
      max-width: none;
      margin-left: 0;
    }
    .optional ~ .corner {
      max-width: none;
      margin-left: -4px;
    }
  }
  @container (max-height: 40px) {
    .corner > p {
      display: none;
    }
    .optional ~ .corner > p:not(.own) {
      display: block;
    }
  }
  /* Not even room for one line. */
  @container (max-height: 8px) {
    .optional ~ .corner {
      display: none;
    }
  }
</style>
