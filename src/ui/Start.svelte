<script lang="ts">
  import { cubicOut } from 'svelte/easing';
  import { fade } from 'svelte/transition';
  import type { Track } from '../core/ports.ts';
  import { motion } from './lib/motion.ts';
  import { JACK, JACK_BOX } from './lib/plug.ts';

  interface Props {
    first: Track | null;
    /** Why the last set ended. */
    problem: string | null;
    canStart: boolean;
    opening: boolean;
    failed: boolean;
    onstart: () => void;
    onretry: () => void;
  }
  const { first, problem, canStart, opening, failed, onstart, onretry }: Props = $props();

  /** The gap and the length of the metal: how far the plug goes to be all the way in. */
  const TRAVEL_PX = 136;
  const plugIn = (_: Element) =>
    motion({
      duration: 260,
      easing: cubicOut,
      css: (_left: number, done: number) => `transform: translateX(${done * TRAVEL_PX}px)`,
    });
</script>

<section out:fade={motion({ delay: 260, duration: 180 })}>
  <div class="words">
    <p class="promise">
      Hear a song you know. About a minute later, hear it mix itself into the next one.
    </p>
    <p class="note" role="status">
      {#if failed}
        The songs did not arrive. Check your connection.
      {:else if !opening && problem}
        {problem}
      {:else if first}
        First up: {first.title}{first.artist ? `, ${first.artist}` : ''}
      {/if}
    </p>
  </div>
  <button disabled={!canStart && !failed} onclick={failed ? onretry : onstart}>
    <span class="plug" out:plugIn>
      <span class="grip">{failed ? 'Try again' : 'Start Set'}</span>
      <svg viewBox="0 0 {JACK_BOX.width} {JACK_BOX.height}" aria-hidden="true">
        <path d={JACK} />
      </svg>
    </span>
    <span class="socket"></span>
  </button>
</section>

<style>
  section {
    grid-area: 2 / 1 / -1 / 2;
    z-index: 1;
    background: var(--page);
    display: grid;
    grid-template-rows: minmax(0, 1fr) auto;
    min-height: 0;
  }

  .words {
    align-self: center;
    padding: 0 var(--right) 0 var(--left);
  }
  .promise {
    max-width: 15em;
    font-size: clamp(36px, min(6.4vw, 11vh), 104px);
    font-weight: 600;
    line-height: 0.98;
    letter-spacing: -0.035em;
    text-wrap: balance;
  }
  .note {
    min-height: 1.25em;
    margin-top: 1.25em;
    color: var(--quiet);
  }

  /* One cable across the page. Pressing pushes the plug into the socket. */
  button {
    --cable: var(--blue);
    display: flex;
    align-items: center;
    height: 112px;
    margin-bottom: max(12vh, env(safe-area-inset-bottom));
    overflow: hidden;
    outline: none;
  }
  button:disabled {
    --cable: var(--pale);
    color: var(--quiet);
    cursor: default;
  }
  /* The whole screen starts the set. */
  button::after {
    content: '';
    position: fixed;
    inset: 0;
  }
  button::before,
  .plug::before {
    content: '';
    flex: 1;
    height: 10px;
    background: var(--cable);
  }
  /* More cable, for when the plug goes in. */
  .plug::before {
    flex: none;
    width: 136px;
    margin-left: -136px;
  }
  .plug {
    display: flex;
    align-items: center;
    transition: translate 120ms ease-out;
  }
  .grip {
    padding: 0 24px;
    border-radius: 12px 4px 4px 12px;
    background: var(--cable);
    font-size: 34px;
    font-weight: 700;
    line-height: 104px;
    letter-spacing: -0.02em;
    white-space: nowrap;
  }
  button:focus-visible .grip {
    outline: 3px solid var(--ink);
    outline-offset: -8px;
  }
  svg {
    width: 122px;
    margin-left: -1px;
    fill: var(--cable);
  }
  .socket {
    display: flex;
    align-items: center;
    width: 8vw;
    height: 104px;
    margin-left: 22px;
    border-radius: 4px 0 0 4px;
    background: var(--cable);
  }
  .socket::before {
    content: '';
    width: 8px;
    height: 62px;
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
