<script lang="ts">
  import { JACK, JACK_BOX } from './lib/plug.ts';

  interface Props {
    /** 0 while the two songs are apart, 1 when they are joined. */
    closeness: number;
    /** The next song is ready to be plugged in. */
    ready: boolean;
  }
  const { closeness, ready }: Props = $props();

  const GRIP = 18;
  const GAP = 10;
  const { width: jack, height } = JACK_BOX;
  /** The plug and the socket each go half the way, so that they meet in the middle. */
  const halfway = (GAP + jack) / 2;
  const socketX = GRIP + jack + GAP;
  const width = socketX + jack;
  const reach = $derived(closeness * halfway);
</script>

<svg viewBox="0 0 {width} {height}">
  <g style:transform="translateX({reach}px)">
    <rect class="wire" x={-halfway} width={halfway} />
    <rect width={GRIP} {height} rx="3" />
    <path d={JACK} transform="translate({GRIP - 0.5})" />
  </g>
  {#if ready}
    <!-- Long enough to hide the metal. -->
    <g style:transform="translateX({-reach}px)">
      <path d="M{socketX} 4h4v12h-4z" />
      <rect x={socketX + 3} width={jack - 3} {height} rx="3" />
      <rect class="wire" x={width} width={halfway} />
    </g>
  {/if}
</svg>

<style>
  svg {
    --wire: 1.5px;
    height: 20px;
    fill: var(--cable);
    /* A rim of 3 pixels keeps the figure away. Up and down in two steps, or a thin wire would leave a gap. */
    filter: drop-shadow(0 1.5px var(--rim)) drop-shadow(0 -1.5px var(--rim))
      drop-shadow(3px 0 var(--rim)) drop-shadow(-3px 0 var(--rim)) drop-shadow(0 2px var(--rim))
      drop-shadow(0 -2px var(--rim));
  }
  .wire {
    height: var(--wire);
    y: calc(10px - var(--wire) / 2);
  }
  g {
    transition: transform 300ms ease-out;
  }
  @media (min-width: 700px) and (min-height: 600px) {
    svg {
      /* Drawn 1.6 times as large, except for the wires. */
      --wire: 0.94px;
      height: 32px;
    }
  }
  @media (prefers-reduced-motion: reduce) {
    g {
      transition: none;
    }
  }
</style>
