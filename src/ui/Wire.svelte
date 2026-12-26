<script lang="ts">
  import type { DeckView } from '../app/view.ts';
  import { wirePaths } from './lib/wire.ts';

  interface Props {
    deck: DeckView | null;
    faint?: boolean;
  }
  const { deck, faint = false }: Props = $props();

  const Y = 12;
  const id = $props.id();
  let width = $state(0);

  const toX = (seconds: number) => (deck?.lengthS ? (seconds / deck.lengthS) * width : 0);
  const heardTo = $derived(toX(deck?.positionS ?? 0));
  const mix = $derived(deck?.mixWindow);
  const paths = $derived(
    wirePaths(width, Y, mix ? { from: toX(mix.fromS), to: toX(mix.toS) } : null),
  );
</script>

<div bind:clientWidth={width}>
  {#if deck}
    <svg {width} height={Y * 2} class={{ faint }}>
      <clipPath {id}><rect width={heardTo} height={Y * 2} /></clipPath>
      <path d={paths.single + paths.pair} class="space" />
      <path d={paths.single + paths.pair} />
      <g clip-path="url(#{id})">
        <path d={paths.single} class="heard space" />
        <path d={paths.single} class="heard" />
        <path d={paths.pair} class="heard pair" />
      </g>
    </svg>
  {/if}
</div>

<style>
  div {
    flex: 1;
    min-width: 0;
    /* Over the rim of the plug, so that it reaches it. */
    z-index: 1;
  }
  svg {
    display: block;
    fill: none;
    stroke: var(--cable);
    stroke-width: 1.5;
  }
  .heard {
    stroke-width: 7;
  }
  .pair {
    stroke-width: 3.5;
  }
  .faint {
    stroke-dasharray: 2 6;
  }
  /* Keeps the figure away from the cable, as on the pad. */
  .space {
    stroke: var(--rim);
    stroke-dasharray: none;
    stroke-width: 7.5;
  }
  .heard.space {
    stroke-width: 13;
  }
</style>
