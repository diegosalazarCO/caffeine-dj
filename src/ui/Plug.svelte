<script lang="ts">
  import type { Snippet } from 'svelte';
  import { cubicOut } from 'svelte/easing';
  import { motion } from './lib/motion.ts';
  import { JACK, JACK_BOX } from './lib/plug.ts';

  interface Props {
    /** It goes all the way in when the page goes. */
    goesIn: boolean;
    disabled?: boolean;
    /** The whole screen presses it. */
    everywhere?: boolean;
    onclick: () => void;
    children: Snippet;
  }
  const { goesIn, disabled = false, everywhere = false, onclick, children }: Props = $props();

  const plugIn = (_: Element) =>
    motion({
      duration: goesIn ? 260 : 0,
      easing: cubicOut,
      css: (_left: number, done: number) => `transform: translateX(calc(${done} * var(--travel)))`,
    });
</script>

<!-- One cable across the page. Pressing pushes the plug into the socket. -->
<button class={{ everywhere }} {disabled} {onclick}>
  <span class="plug" out:plugIn|global>
    <span class="grip">{@render children()}</span>
    <svg viewBox="0 0 {JACK_BOX.width} {JACK_BOX.height}" aria-hidden="true">
      <path d={JACK} />
    </svg>
  </span>
  <span class="socket"></span>
</button>

<style>
  button {
    /* Everything grows with the height of the plug, and is drawn for one of 104 pixels. */
    --unit: calc(var(--plug, 104px) / 104);
    /* The gap and the length of the metal: how far the plug goes to be all the way in. */
    --travel: calc(136 * var(--unit));
    --cable: var(--blue);
    display: flex;
    align-items: center;
    width: 100%;
    overflow: hidden;
    outline: none;
  }
  button:disabled {
    --cable: var(--pale);
    color: var(--quiet);
    cursor: default;
  }
  .everywhere::after {
    content: '';
    position: fixed;
    inset: 0;
  }
  .everywhere .plug {
    min-width: max-content;
  }
  button::before,
  .plug::before {
    content: '';
    flex: 1 0 var(--cable-min, 0);
    height: var(--cable-width, 10px);
    background: var(--cable);
  }
  /* More cable, for when the plug goes in. */
  .plug::before {
    flex: none;
    width: var(--travel);
    margin-left: calc(-1 * var(--travel));
  }
  .plug {
    display: flex;
    align-items: center;
    min-width: 0;
    margin-block: 4px;
    transition: translate 120ms ease-out;
  }
  .grip {
    display: grid;
    align-content: center;
    box-sizing: border-box;
    min-width: 0;
    min-height: var(--plug, 104px);
    padding: var(--grip-pad, 0) calc(24 * var(--unit));
    border-radius: 12px 4px 4px 12px;
    background: var(--cable);
    font-size: calc(34 * var(--unit));
    font-weight: 700;
    letter-spacing: -0.02em;
  }
  button:focus-visible .grip {
    outline: 3px solid var(--ink);
    outline-offset: -8px;
  }
  svg {
    flex: none;
    width: calc(122 * var(--unit));
    margin-left: -1px;
    fill: var(--cable);
  }
  .socket {
    display: flex;
    flex: none;
    align-items: center;
    align-self: stretch;
    width: 8vw;
    margin: var(--socket-gap, 4px) 0 var(--socket-gap, 4px) calc(22 * var(--unit));
    border-radius: var(--socket-radius, 4px 0 0 4px);
    background: var(--cable);
  }
  .socket::before {
    content: '';
    width: 8px;
    height: calc(62 * var(--unit));
    margin-left: -8px;
    background: inherit;
  }
  @media (hover: hover) {
    button:enabled:hover .plug {
      translate: 6px;
    }
  }
  button:enabled:active .plug {
    translate: 14px;
  }
  @media (prefers-reduced-motion: reduce) {
    .plug {
      transition: none;
    }
  }
</style>
