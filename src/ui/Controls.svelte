<script lang="ts">
  import { onMount, type Snippet } from 'svelte';
  import type { Preset } from '../core/style.ts';
  import Choices from './Choices.svelte';
  import { hold } from './lib/hold.ts';
  import { PRESETS } from './lib/keys.ts';
  import { TILES, type Tile } from './lib/moods.ts';
  import { JACK, JACK_BOX } from './lib/plug.ts';

  interface Props {
    playing: boolean;
    building: boolean;
    canBuild: boolean;
    canMixNext: boolean;
    preset: Preset;
    keepsEffect: boolean;
    /** Where the live Remixer plays: pads in the place of Mix Next, and something else in that of the choices. */
    live?: { readonly pads: Snippet; readonly aside: Snippet };
    /** What the listener is in the mood for. Null where that can be seen already. */
    chosen: readonly Tile[] | null;
    onplay: () => void;
    onbuild: (held: boolean) => void;
    onmixnext: () => void;
    onpreset: (preset: Preset) => void;
    oncrates: () => void;
  }
  let {
    playing,
    building,
    canBuild,
    canMixNext,
    preset,
    keepsEffect = $bindable(),
    live,
    chosen,
    onplay,
    onbuild,
    onmixnext,
    onpreset,
    oncrates,
  }: Props = $props();

  const holdBuild = hold((held) => onbuild(held));
  let play: HTMLButtonElement;
  // Start Set had the focus and is gone.
  onMount(() => play.focus({ preventScroll: true }));
</script>

<div class="controls">
  <div>
    <button class="play" bind:this={play} onclick={onplay} aria-label={playing ? 'Pause' : 'Play'}>
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d={playing ? 'M4 3h5v18H4zM15 3h5v18h-5z' : 'M5 2 22 12 5 22z'} />
      </svg>
    </button>
    {#if live}
      <!-- One of the pads opens the same. -->
    {:else if chosen}
      <button
        class="crates"
        aria-haspopup="dialog"
        aria-label={['Moods', ...chosen.map(({ label }) => label)].join(', ')}
        onclick={oncrates}
      >
        Moods
        <span class="lights">
          {#each chosen.length ? chosen : Object.values(TILES) as { label, colour } (label)}
            <i style:background={colour}></i>
          {/each}
        </span>
      </button>
    {:else}
      <button class="crates" aria-haspopup="dialog" onclick={oncrates}>Songs</button>
    {/if}
  </div>

  <div>
    <button
      class={['solid build', { held: building }]}
      aria-disabled={!canBuild}
      aria-keyshortcuts="B"
      {@attach holdBuild}
    >
      Hold to Build
    </button>
    {#if live}
      <div class="pads">{@render live.pads()}</div>
    {:else}
      <button class="mix" disabled={!canMixNext} aria-keyshortcuts="N" onclick={onmixnext}>
        <span class="solid">Mix Next</span>
        <svg viewBox="0 0 {JACK_BOX.width} {JACK_BOX.height}" aria-hidden="true">
          <path d={JACK} />
        </svg>
      </button>
    {/if}
  </div>

  <div>
    {#if live}
      {@render live.aside()}
    {:else}
      <div class="presets">
        <Choices label="How to mix" options={PRESETS} chosen={preset} onchoose={onpreset} />
      </div>
      <button
        class="choice keep"
        aria-label="Keep effect"
        aria-pressed={keepsEffect}
        onclick={() => (keepsEffect = !keepsEffect)}
      >
        <span>Keep <span class="what">effect</span></span>
      </button>
    {/if}
  </div>
</div>

<style>
  /* On a phone the choices stand above the three big buttons, which are closest to the thumb. */
  .controls {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    column-gap: 12px;
  }
  .controls::before {
    content: '';
    order: 1;
    flex-basis: 100%;
  }
  .controls > div {
    display: contents;
  }
  .play,
  .build,
  .pads,
  .mix {
    order: 2;
  }

  .play {
    display: grid;
    place-content: center start;
    width: 48px;
    height: 52px;
  }
  .play svg {
    width: 30px;
    fill: var(--ink);
  }

  .build {
    flex: 1;
    height: 52px;
    touch-action: none;
  }
  .build.held {
    background: var(--ink);
    color: var(--page);
  }
  .pads {
    display: grid;
    flex: 2.8;
    grid-auto-columns: minmax(44px, 1fr);
    grid-auto-flow: column;
    gap: 5px;
    height: 52px;
    touch-action: none;
  }
  @media (max-height: 360px) {
    .pads,
    .controls:has(.pads) :is(.play, .build) {
      height: 44px;
      min-height: 0;
    }
  }
  /* The pads leave it two short lines. */
  .build:has(~ .pads) {
    white-space: normal;
  }
  .mix {
    display: flex;
    flex: 1.35;
    align-items: center;
  }
  .mix span {
    flex: 1;
    line-height: 52px;
    border-radius: 6px 2px 2px 6px;
  }
  .mix svg {
    height: 36px;
    margin-left: -1px;
    fill: var(--cable);
  }
  .mix:active span {
    background: var(--ink);
    color: var(--page);
  }
  .mix:active svg {
    fill: var(--ink);
  }
  .mix:disabled span,
  .build[aria-disabled='true'] {
    background: var(--cable-dim);
    color: var(--quiet);
  }
  .mix:disabled svg {
    fill: var(--cable-dim);
  }
  .mix:disabled,
  .build[aria-disabled='true'] {
    cursor: default;
  }

  /* The words share the room between the other two. */
  .presets {
    --choice-gap: 6px;
    --choice-spread: space-between;
    flex: 1;
    max-width: 200px;
    margin: 0 auto;
  }
  .crates {
    position: relative;
    min-width: 48px;
  }
  /* The colours of the moods, where the other words have their cable. */
  .lights {
    position: absolute;
    inset: auto 0 6px;
    display: flex;
    height: 8px;
  }
  .lights i {
    flex: 1;
  }
  @media (max-width: 374px) {
    .controls {
      column-gap: 8px;
    }
  }
  @media (max-width: 359px) {
    .controls {
      column-gap: 6px;
    }
    .mix svg {
      height: 26px;
    }
    /* Or it would take a line of its own away from the pad. */
    .keep {
      min-width: 44px;
    }
    .what {
      display: none;
    }
  }

  @media (min-width: 1000px), (min-width: 700px) and (max-height: 480px) {
    .controls {
      display: grid;
      grid-template-columns: 1fr auto 1fr;
    }
    .controls::before {
      content: none;
    }
    .controls > div {
      display: flex;
      align-items: center;
      gap: 16px;
    }
    .controls > div:last-child {
      justify-content: end;
    }
    .presets {
      --choice-gap: 16px;
      flex: none;
      max-width: none;
      margin: 0;
    }
    .play,
    .build,
    .pads,
    .mix {
      flex: none;
      order: 0;
    }
    .pads {
      grid-auto-columns: 84px;
    }
    .solid {
      padding: 0 20px;
    }
  }
  @media (min-width: 1000px) {
    .controls > div {
      gap: 24px;
    }
    .presets {
      --choice-gap: 24px;
    }
    .controls > div:last-child {
      gap: 40px;
    }
    .solid {
      padding: 0 28px;
    }
  }
</style>
