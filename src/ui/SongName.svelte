<script lang="ts">
  import { cubicInOut } from 'svelte/easing';
  import { fade } from 'svelte/transition';
  import type { Track } from '../core/ports.ts';
  import { motion } from './lib/motion.ts';

  interface Props {
    track: Track | undefined;
    label: string;
    /** The next song, on the right. */
    incoming?: boolean;
    /** One line on a phone and in a low window. */
    compact?: boolean;
  }
  const { track, label, incoming = false, compact = false }: Props = $props();

  /** More letters than fit at full size. */
  const LONG_TITLE = 34;

  /** The next song moves over to the left when it becomes the one that plays. */
  const comeOver = (_: Element) =>
    motion({
      duration: 600,
      easing: cubicInOut,
      css: (_done: number, left: number) => `transform: translateX(${incoming ? 0 : left * 50}vw)`,
    });
</script>

<div class={['name', { incoming, compact }]}>
  {#key track?.id}
    {#if track}
      <div in:comeOver out:fade={motion({ duration: 150 })}>
        <p class="label">{label}</p>
        <h2 class={{ long: track.title.length > LONG_TITLE }} title={track.title}>{track.title}</h2>
        <p class="artist">{track.artist ?? ''}</p>
      </div>
    {/if}
  {/key}
</div>

<style>
  .name {
    display: grid;
    align-items: end;
    min-width: 0;
    text-align: left;
  }
  .name > div {
    grid-area: 1 / 1;
    min-width: 0;
  }
  .incoming {
    text-align: right;
  }

  h2 {
    display: -webkit-box;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 3;
    line-clamp: 3;
    overflow: hidden;
    overflow-wrap: anywhere;
    text-wrap: balance;
    /* Room for the tails of letters. */
    margin-bottom: -0.16em;
    padding-bottom: 0.16em;
    font-size: 30px;
    font-weight: 700;
    line-height: 1;
    letter-spacing: -0.03em;
  }
  .incoming h2 {
    font-size: 21px;
    font-weight: 500;
    line-height: 1.05;
    letter-spacing: -0.02em;
  }
  h2.long {
    font-size: 23px;
    -webkit-line-clamp: 4;
    line-clamp: 4;
  }
  .incoming h2.long {
    font-size: 17px;
  }
  .label,
  .artist {
    color: var(--quiet);
    font-size: 15px;
  }
  .label {
    margin-bottom: 4px;
  }
  .artist {
    overflow: hidden;
    min-height: 1.25em;
    margin-top: 6px;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  @media (max-width: 359px), (max-height: 600px) {
    h2 {
      font-size: 26px;
    }
    .incoming h2 {
      font-size: 18px;
    }
  }
  @media (max-height: 480px) {
    h2,
    h2.long {
      -webkit-line-clamp: 1;
      line-clamp: 1;
    }
    .label {
      margin-bottom: 0;
    }
    .artist {
      margin-top: 0;
    }
  }
  /* Where every line counts, the pads name the songs already. */
  @media (max-height: 360px) {
    .compact .artist {
      display: none;
    }
  }
  @media (max-width: 699px) {
    .compact .label {
      margin-bottom: 0;
    }
    .compact .artist {
      margin-top: 0;
    }
  }

  @media (min-width: 700px) and (min-height: 600px) {
    h2 {
      font-size: 72px;
      line-height: 0.94;
      letter-spacing: -0.045em;
      -webkit-line-clamp: 2;
      line-clamp: 2;
    }
    .incoming h2 {
      font-size: 40px;
      line-height: 0.98;
      letter-spacing: -0.035em;
    }
    h2.long {
      font-size: 48px;
      -webkit-line-clamp: 3;
      line-clamp: 3;
    }
    .incoming h2.long {
      font-size: 28px;
    }
    .label,
    .artist {
      font-size: 17px;
    }
    .artist {
      margin-top: 10px;
    }
  }
  .compact :is(h2, h2.long) {
    -webkit-line-clamp: 1;
    line-clamp: 1;
  }
</style>
