<script lang="ts">
  import { prefersReducedMotion } from 'svelte/motion';
  import type { SessionView } from '../app/view.ts';
  import Joint from './Joint.svelte';
  import { minutes } from '../core/lib/time.ts';
  import SongName from './SongName.svelte';
  import Wire from './Wire.svelte';

  interface Props {
    view: SessionView;
    playing: boolean;
    message: string | null;
    /** The live Remixer. Its pads need the room, and what comes next has a card there. It is here only while it comes in. */
    compact?: boolean;
  }
  const { view, playing, message, compact = false }: Props = $props();

  /** The plug starts to move this long before the mix. */
  const APPROACH_S = 8;

  const { live, next } = $derived(view);
  const mixing = $derived(view.phase === 'TRANSITIONING');
  const named = $derived(!compact || mixing);
  const closeness = $derived.by(() => {
    if (mixing) return 1;
    if (!live?.mixWindow || prefersReducedMotion.current) return 0;
    return Math.max(0, 1 - (live.mixWindow.fromS - live.positionS) / APPROACH_S);
  });
</script>

<section aria-label="Now and next" class={{ compact }}>
  <div class={['names clear', { alone: !named }]}>
    <SongName
      {compact}
      track={live?.track}
      label={mixing ? 'Going out' : playing ? 'Playing' : 'Paused'}
    />
    {#if named}
      <SongName
        {compact}
        incoming
        track={next?.track}
        label={mixing ? 'Coming in' : next?.ready ? 'Next' : 'Next, loading'}
      />
    {/if}
  </div>
  <div class="wires" aria-hidden="true">
    <Wire deck={live} />
    <Joint {closeness} ready={next?.ready ?? false} />
    <Wire deck={next} faint={!next?.ready} />
  </div>
  <div class="facts clear">
    <p>
      {#if live}{minutes(live.positionS)} <span>/ {minutes(live.lengthS)}</span>{/if}
    </p>
    <p class="message" role="status">{message}</p>
    <p>
      {#if named && next?.lengthS}
        {#if mixing}{minutes(next.positionS)} <span>/</span>{/if}
        <span>{minutes(next.lengthS)}</span>
      {/if}
    </p>
  </div>
</section>

<style>
  .names,
  .facts {
    display: grid;
    padding: 0 var(--right) 0 var(--left);
  }
  .names {
    grid-template-columns: minmax(0, 1.25fr) minmax(0, 1fr);
    column-gap: 20px;
    height: 148px;
  }
  .alone {
    grid-template-columns: minmax(0, 1fr);
  }
  .wires {
    isolation: isolate;
    display: flex;
    align-items: center;
    height: 44px;
  }
  .facts {
    /* The message is in the middle, unless the times need the room. */
    grid-template-columns: minmax(max-content, 1fr) auto minmax(max-content, 1fr);
    column-gap: 8px;
    height: 24px;
  }
  .facts p:last-child {
    text-align: right;
  }
  .facts p {
    white-space: nowrap;
  }
  .message {
    font-weight: 700;
    font-size: 18px;
    line-height: 20px;
  }
  span {
    color: var(--quiet);
  }

  @media (max-width: 359px) {
    .message {
      font-size: 16px;
    }
  }
  @media (max-height: 600px) {
    .names {
      height: 126px;
    }
  }
  @media (max-height: 480px) {
    .names {
      height: 66px;
    }
    .wires {
      height: 28px;
    }
  }

  @media (max-width: 699px) {
    .compact .names {
      height: 66px;
    }
    .compact .wires {
      height: 28px;
    }
  }
  @media (max-height: 360px) {
    .compact .names {
      height: 48px;
    }
  }

  @media (min-width: 700px) and (min-height: 600px) {
    .names {
      grid-template-columns: minmax(0, 1fr) minmax(0, 0.6fr);
      column-gap: 16vw;
      height: 232px;
    }
    .wires {
      height: 64px;
    }
    .facts {
      height: 40px;
    }
    .message {
      font-size: 32px;
      line-height: 36px;
      letter-spacing: -0.02em;
    }
    .alone {
      grid-template-columns: minmax(0, 1fr);
    }
    .compact .names {
      height: 128px;
    }
    .compact .wires {
      height: 48px;
    }
  }
</style>
