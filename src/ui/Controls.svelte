<script lang="ts">
  import { onMount } from 'svelte';
  import type { Preset } from '../core/transition.ts';
  import { hold } from './lib/hold.ts';
  import { PRESETS } from './lib/keys.ts';
  import { JACK, JACK_BOX } from './lib/plug.ts';

  interface Props {
    playing: boolean;
    building: boolean;
    canBuild: boolean;
    canMixNext: boolean;
    preset: Preset;
    keepsEffect: boolean;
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
    <button class="crates" onclick={oncrates}>Songs</button>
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
    <button class="mix" disabled={!canMixNext} aria-keyshortcuts="N" onclick={onmixnext}>
      <span class="solid">Mix Next</span>
      <svg viewBox="0 0 {JACK_BOX.width} {JACK_BOX.height}" aria-hidden="true">
        <path d={JACK} />
      </svg>
    </button>
  </div>

  <div>
    <fieldset aria-label="How to mix">
      {#each PRESETS as { preset: value, label } (value)}
        <label class="choice">
          <input
            type="radio"
            name="preset"
            {value}
            checked={preset === value}
            onchange={() => onpreset(value)}
          />
          {label}
        </label>
      {/each}
    </fieldset>
    <button class="choice" aria-pressed={keepsEffect} onclick={() => (keepsEffect = !keepsEffect)}>
      Keep effect
    </button>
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

  .solid {
    border-radius: 6px;
    background: var(--blue);
    font-weight: 700;
    text-align: center;
    white-space: nowrap;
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
    fill: var(--blue);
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
    background: var(--pale);
    color: var(--quiet);
  }
  .mix:disabled svg {
    fill: var(--pale);
  }
  .mix:disabled,
  .build[aria-disabled='true'] {
    cursor: default;
  }

  fieldset {
    display: flex;
    gap: 14px;
    margin: 0 auto;
    padding: 0;
    border: 0;
  }
  .crates {
    min-width: 48px;
  }
  .choice {
    position: relative;
    display: grid;
    align-items: center;
    height: 48px;
    color: var(--quiet);
    white-space: nowrap;
    cursor: pointer;
    touch-action: manipulation;
  }
  /* A thin cable for what can be chosen, a thick one for what is. */
  .choice::after {
    content: '';
    position: absolute;
    inset: auto 0 9px;
    height: 1.5px;
    background: var(--blue);
  }
  .choice:has(:checked),
  .choice[aria-pressed='true'] {
    color: var(--ink);
    font-weight: 700;
  }
  .choice:has(:checked)::after,
  .choice[aria-pressed='true']::after {
    height: 5px;
  }
  /* Wider than its word, for a thumb. */
  input {
    position: absolute;
    inset: 0 -7px;
    width: calc(100% + 14px);
    height: 100%;
    margin: 0;
    opacity: 0;
    cursor: inherit;
  }
  .choice:has(:focus-visible) {
    outline: 3px solid var(--ink);
    outline-offset: 2px;
  }

  @media (max-width: 359px) {
    .controls {
      column-gap: 6px;
    }
    .solid {
      font-size: 15px;
    }
    fieldset {
      gap: 8px;
    }
    input {
      inset: 0 -4px;
      width: calc(100% + 8px);
    }
    .mix svg {
      height: 26px;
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
    fieldset {
      gap: 16px;
      margin: 0;
    }
    .play,
    .build,
    .mix {
      flex: none;
      order: 0;
    }
    .solid {
      padding: 0 20px;
    }
  }
  @media (min-width: 1000px) {
    .controls > div,
    fieldset {
      gap: 24px;
    }
    .controls > div:last-child {
      gap: 40px;
    }
    .solid {
      padding: 0 28px;
    }
  }
</style>
