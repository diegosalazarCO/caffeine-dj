<script lang="ts">
  import type { SessionView } from '../app/view.ts';
  import type { Wish } from '../core/wish.ts';
  import { REMIXER_TILE } from './lib/moods.ts';
  import { listRemixes } from './lib/remixes.ts';
  import { parts } from './lib/words.ts';

  interface Props {
    view: SessionView;
    /** All of them beside each other. */
    inOneRow?: boolean;
    onwish: (change: Partial<Wish>) => void;
  }
  const { view, inOneRow = false, onwish }: Props = $props();

  const remixes = $derived(listRemixes(view.crates));
  const chosen = $derived(view.wish.remixer?.chosen ?? []);
  /** They play in the order in which they are listed, whichever was chosen first. */
  const toggle = (id: string) => {
    const now = remixes
      .map((remix) => remix.id)
      .filter((other) => chosen.includes(other) !== (other === id));
    onwish({ remixer: { on: true, chosen: now } });
  };
</script>

<div
  class={['remixes', { choosing: chosen.length, row: inOneRow }]}
  role="group"
  aria-label="Mixes"
  style:--tile={REMIXER_TILE.colour}
>
  {#each remixes as remix (remix.id)}
    <button
      class={{ on: chosen.includes(remix.id) }}
      aria-pressed={chosen.includes(remix.id)}
      aria-label="{remix.label}, {parts(remix.parts)}"
      onclick={() => toggle(remix.id)}
    >
      <span>{remix.label}</span>
      <small>{parts(remix.parts)}</small>
    </button>
  {/each}
</div>

<style>
  /* In the place of the moods. Many remixes scroll. */
  .remixes {
    position: absolute;
    inset: 0 auto 0 0;
    width: min(var(--across), 900px);
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(min(100%, 250px), 1fr));
    grid-auto-rows: minmax(48px, max-content);
    align-content: start;
    gap: 6px;
    overflow-y: auto;
    overscroll-behavior: contain;
    touch-action: pan-y;
  }
  button {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 12px;
    padding: 10px 16px;
    border-radius: 8px;
    background: var(--tile);
    color: var(--on-tile);
    font-size: clamp(16px, 5vw, 20px);
    font-weight: 700;
    line-height: 1.2;
    letter-spacing: -0.02em;
    text-wrap: balance;
  }
  /* All of them play until some are chosen. Then only those keep their colour. */
  .choosing button:not(.on) {
    background: color-mix(in srgb, var(--tile) 30%, var(--page));
    box-shadow: inset 0 0 0 1.5px var(--tile);
    color: var(--quiet);
    font-weight: 500;
  }
  /* Chosen: the same orange line as on a mood. */
  .on {
    box-shadow: inset 0 -4px 0 var(--cable);
  }
  /* On the main screen. The end of a name can be all that tells two remixes apart, so it has a second line. */
  .row {
    grid: 100% / auto-flow minmax(156px, 300px);
    overflow: auto hidden;
    touch-action: pan-x;
  }
  .row button {
    padding: 6px 14px;
    font-size: 17px;
    line-height: 1.1;
    text-align: left;
  }
  small {
    flex: none;
    font-size: 14px;
    font-weight: 400;
    letter-spacing: 0;
  }
  button:focus-visible {
    outline-offset: -4px;
  }
</style>
