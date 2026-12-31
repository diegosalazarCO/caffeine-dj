<script lang="ts">
  import type { Snippet } from 'svelte';
  import { fade } from 'svelte/transition';
  import { HANDOVER, motion } from './lib/motion.ts';

  interface Props {
    /** One thing to do, in large letters. */
    promise: string;
    note: Snippet;
    children: Snippet;
  }
  const { promise, note, children }: Props = $props();
</script>

<section out:fade={motion(HANDOVER)}>
  <div class="words">
    <p class="promise">{promise}</p>
    <div class="note">{@render note()}</div>
  </div>
  {@render children()}
</section>

<style>
  /* The words get the room that the plugs leave. */
  section {
    grid-area: 2 / 1 / -1 / 2;
    z-index: 1;
    background: var(--page);
    display: grid;
    grid-template: minmax(min-content, 1fr) minmax(0, max-content) auto / minmax(0, 1fr);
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
  /* The choice of the DJ moves up to the words there, see `StartBay.svelte`. */
  @media (orientation: landscape) and (max-height: 374px) {
    .words {
      align-self: start;
    }
    .promise {
      font-size: 28px;
    }
  }
  /* Where the page is low, one of its two lines goes to the pads of two DJs. `StartBay.svelte` counts on it. */
  @media (max-width: 699px) and (max-height: 699px) and (orientation: portrait) {
    section:has(:global(.pair)) .promise {
      font-size: min(7.7vw, 30px);
    }
  }
  .note {
    min-height: 1.25em;
    margin-top: 1.25em;
    color: var(--quiet);
  }
</style>
