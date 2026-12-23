<script lang="ts">
  import { prefersReducedMotion } from 'svelte/motion';
  import type { SessionView } from '../app/view.ts';
  import { Dancer } from './lib/dancer.ts';
  import { drawLeg, standIn, STILL, type PlugAt } from './lib/leg.ts';
  import { JACK, JACK_BOX } from './lib/plug.ts';

  interface Props {
    view: SessionView;
    /** There is sound to move to. */
    audible: boolean;
    /** How high the pad is, at the lower end of the room. */
    pad: number;
  }
  const { view, audible, pad }: Props = $props();

  const GRIP = 30;
  const WEIGHTS = ['thin', 'middle', 'thick'] as const;

  let width = $state(0);
  let height = $state(0);
  let hidden = $state(document.hidden);
  let movement = $state.raw(STILL);
  /** Until the page has been laid out, it has no size. No screen is smaller than this. */
  const SMALLEST = 100;
  const stand = $derived(
    Math.min(width, height) < SMALLEST ? null : standIn({ width, height }, height - pad / 2),
  );
  const drawing = $derived(stand && drawLeg(stand, movement));
  const seen = $derived(stand !== null && !hidden);

  /** Its cable goes a little way into the grip. */
  function placeOf({ x, y, angle, size, length }: PlugAt) {
    const unit = size / JACK_BOX.height;
    const middle = JACK_BOX.height / 2;
    return `translate(${x} ${y}) rotate(${angle}) scale(${unit * length} ${unit}) translate(-2 ${-middle})`;
  }

  let dancer = new Dancer();
  const calm = $derived(prefersReducedMotion.current);

  let frame = 0;
  function draw(nowMs: number) {
    movement = dancer.movementAt(nowMs);
    // It stops by itself once the leg has come to rest.
    frame = dancer.moving ? requestAnimationFrame(draw) : 0;
  }

  $effect(() => {
    // While the sound stands still, so do the beats, and the clocks would learn from that.
    if (audible) dancer.look(view, performance.now());
  });
  $effect(() => {
    if (calm) {
      // Whoever allows movement again sees it start from the still leg.
      dancer = new Dancer();
      movement = STILL;
      return;
    }
    dancer.setAwake(audible, performance.now());
    if (!seen || !dancer.moving) return;
    frame = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(frame);
  });
</script>

<svelte:document onvisibilitychange={() => (hidden = document.hidden)} />

<div aria-hidden="true" bind:clientWidth={width} bind:clientHeight={height}>
  {#if stand && drawing}
    <svg {width} {height}>
      <g transform="translate({stand.x} {stand.y}) scale({stand.scale})">
        {#each WEIGHTS as weight (weight)}
          <path d={drawing.lines[weight]} stroke-width={stand.widths[weight] / stand.scale} />
        {/each}
        {#each drawing.plugs as plug, toe (toe)}
          <g class="plug" transform={placeOf(plug)}>
            <rect width={GRIP} height={JACK_BOX.height} rx="4" />
            <path d={JACK} transform="translate({GRIP - 0.5})" />
          </g>
        {/each}
      </g>
    </svg>
  {/if}
</div>

<style>
  div {
    position: absolute;
    inset: 0;
    pointer-events: none;
  }
  svg {
    position: absolute;
    overflow: visible;
    fill: none;
    stroke: var(--blue);
  }
  .plug {
    fill: var(--blue);
    stroke: none;
  }
</style>
