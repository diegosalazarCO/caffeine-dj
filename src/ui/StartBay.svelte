<script lang="ts">
  import type { SessionView } from '../app/view.ts';
  import type { Wish } from '../core/wish.ts';
  import type { StyleId } from '../core/jam/loops.ts';
  import type { Mood } from '../core/mood.ts';
  import DjPads from './DjPads.svelte';
  import { STYLE_TILES } from './lib/styles.ts';
  import { parts, songs, styles } from './lib/words.ts';
  import Plug from './Plug.svelte';

  interface Props {
    view: SessionView;
    /** The tiles there are. All of them, unless somebody knows better. */
    moods?: readonly Mood[];
    opening: boolean;
    /** Said while opening. */
    looking: string;
    /** The Mac has not heard every song yet. */
    listening?: boolean;
    /** Something stands below. */
    footed?: boolean;
    onwish: (change: Partial<Wish>) => void;
    /** A style was picked for the live Remixer. */
    onstyle?: (style: StyleId) => void;
    onstart: () => void;
  }
  const {
    view,
    moods,
    opening,
    looking,
    listening = false,
    footed = false,
    onwish,
    onstyle = () => {},
    onstart,
  }: Props = $props();

  const remixer = $derived(view.wish.remixer);
  /** What there is to play from. */
  const stock = $derived.by(() => {
    if (opening) return looking;
    if (!view.jam) return remixer?.on ? parts(view.songs) : songs(view.songs);
    const { places } = view.jam;
    const first = places.find(({ state }) => state === 'coming' || state === 'loading');
    if (first) return `${STYLE_TILES[first.style].label} first`;
    return styles(places.filter(({ state }) => state !== 'none').length);
  });
</script>

<div class={['bay', { footed, pair: remixer }]}>
  <div class="pads">
    <DjPads {view} {moods} {opening} {listening} {onwish} {onstyle} />
  </div>
  <Plug goesIn disabled={!view.canStart} onclick={onstart}>
    <span class="start">Start Set</span>
    <small>{stock}</small>
  </Plug>
</div>

<style>
  /* The cables of the moods and the plug of Start Set go into one panel along the edge. */
  .bay {
    --rail: 5vw;
    --space: 8px;
    --foot: 0px;
    --safe: env(safe-area-inset-top) + env(safe-area-inset-bottom);
    --across: 100vw - var(--left) - var(--rail) - var(--space);
    /* All that is above and below the pads. */
    --rest: 312px;
    --dj: 0px;
    --down: 100dvh - var(--rest) - var(--foot) - var(--dj) - (var(--safe));
    --lead: 5px;
    --plug: 88px;
    --plug-gap: 16px;
    --socket-gap: 0;
    --socket-radius: 0;
    position: relative;
    padding-bottom: env(safe-area-inset-bottom);
  }
  .bay::after {
    content: '';
    position: absolute;
    z-index: -1;
    inset: 0 0 0 auto;
    width: var(--rail);
    background: var(--blue);
  }
  .bay:has(:global(:disabled))::after {
    background: var(--pale);
  }
  .pads {
    overflow: clip;
    margin-right: var(--rail);
    padding: 4px 0 0 var(--left);
  }
  .pair {
    --dj: 76px;
  }
  .start {
    white-space: nowrap;
  }
  small {
    font-size: 15px;
    font-weight: 400;
    letter-spacing: 0;
    white-space: nowrap;
  }
  .footed {
    --foot: 64px;
  }

  @media (max-height: 600px) {
    .bay {
      --rest: 256px;
      --plug: 72px;
      --plug-gap: 10px;
    }
  }
  /* A Mac at 200 %, where the page leaves out what stands below. */
  @media (max-height: 400px) {
    .footed {
      --foot: 0px;
    }
  }
  @media (min-width: 700px), (orientation: landscape) {
    .bay {
      --rail: 8vw;
      --space: 40px;
      --rest: 236px;
      --lead: 3px;
    }
    .pair {
      --dj: 48px;
    }
  }
  /* A small phone held sideways. The choice moves up, to where the words leave room. */
  @media (orientation: landscape) and (max-height: 385px) {
    .pair {
      --dj: 33px;
    }
    .pair .pads {
      margin-top: -15px;
    }
  }
  /* The same in Safari, whose bars take some of the height. The pads get what is empty around the words. */
  @media (orientation: landscape) and (max-height: 374px) {
    .bay {
      --rest: 190px;
    }
  }
  @media (min-width: 700px) and (min-height: 600px) {
    .bay {
      --rest: 340px;
      --lead: 8px;
      --plug: 104px;
      --plug-gap: 20px;
    }
    .footed {
      --foot: 168px;
    }
  }
</style>
