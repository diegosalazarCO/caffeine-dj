<script lang="ts">
  import type { SessionView } from '../app/view.ts';
  import type { Mood } from '../core/mood.ts';
  import { songs } from './lib/words.ts';
  import MoodPads from './MoodPads.svelte';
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
    onchoose: (moods: Mood[]) => void;
    onstart: () => void;
  }
  const {
    view,
    moods,
    opening,
    looking,
    listening = false,
    footed = false,
    onchoose,
    onstart,
  }: Props = $props();
</script>

<div class={['bay', { footed }]}>
  <div class="pads">
    <MoodPads
      {moods}
      chosen={view.wish.moods}
      counts={opening ? null : view.moods}
      {listening}
      {onchoose}
    />
  </div>
  <Plug goesIn disabled={!view.canStart} onclick={onstart}>
    <span class="start">Start Set</span>
    <small>{opening ? looking : songs(view.songs)}</small>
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
    --down: 100dvh - var(--rest) - var(--foot) - (var(--safe));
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
