<script lang="ts">
  import { DEMO_MOODS } from '../app/demo.ts';
  import type { SessionView } from '../app/view.ts';
  import type { Wish } from '../core/wish.ts';
  import type { Track } from '../core/ports.ts';
  import FigureChoice from './FigureChoice.svelte';
  import Help from './Help.svelte';
  import type { ChosenFigure } from './leg/figures.ts';
  import MoodPads from './MoodPads.svelte';
  import Sheet from './Sheet.svelte';
  import SongList from './SongList.svelte';

  interface Props {
    view: SessionView;
    queued: readonly string[];
    /** They are not on the main screen. */
    hasPads: boolean;
    onwish: (change: Partial<Wish>) => void;
    onqueue: (track: Track) => void;
    /** Null where none can be drawn. */
    figure: ChosenFigure | null;
    onfigure: (figure: ChosenFigure) => void;
    onclose: () => void;
  }
  const { view, queued, hasPads, onwish, onqueue, figure, onfigure, onclose }: Props = $props();

  const CREDITS = 'https://github.com/diegosalazarCO/caffeine-dj/blob/main/CREDITS.md';
</script>

<Sheet label={hasPads ? 'Moods' : 'Songs'} {onclose}>
  {#snippet header()}
    <p>Tap a song to hear it next.</p>
  {/snippet}
  {#if hasPads}
    <div class="pads">
      <MoodPads {view} moods={DEMO_MOODS} {onwish} />
    </div>
  {/if}
  <SongList {view} {queued} {onqueue} />
  <p>
    The artists share these songs under the licence beside each. We shortened and re-encoded them,
    and the app mixes them.
    <a href={CREDITS} target="_blank" rel="noopener">All credits</a>
  </p>
  {#if figure}
    <FigureChoice {figure} {onfigure} />
  {/if}
  <Help />
</Sheet>

<style>
  .pads {
    --across: 100vw - var(--left) - var(--right);
    --down: 242px;
    margin: 4px 0 16px;
  }
  @media (min-width: 700px), (orientation: landscape) {
    .pads {
      --down: 118px;
    }
  }
  @media (min-width: 700px) and (min-height: 600px) {
    p {
      font-size: 17px;
    }
  }
</style>
