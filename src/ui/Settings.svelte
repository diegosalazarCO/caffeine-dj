<script lang="ts">
  import type { Leaving } from '../core/deck.ts';
  import type { Broadcast } from '../app/broadcast.ts';
  import type { JamReport } from '../app/jam-view.ts';
  import Choices from './Choices.svelte';
  import FigureChoice from './FigureChoice.svelte';
  import Help from './Help.svelte';
  import type { ChosenFigure } from './leg/figures.ts';
  import { nightReport } from './lib/words.ts';
  import Setting from './Setting.svelte';
  import Speakers from './Speakers.svelte';

  interface Props {
    leaving: Leaving;
    onleaving: (leaving: Leaving) => void;
    /** Null where none can be drawn. */
    figure: ChosenFigure | null;
    onfigure: (figure: ChosenFigure) => void;
    /** How the live Remixer is doing on this phone. Null while the other DJ plays. */
    report: JamReport | null;
    /** The way to other devices at home. */
    broadcast: Pick<Broadcast, 'subscribe' | 'start' | 'stop'> | null;
  }
  const { leaving, onleaving, figure, onfigure, report, broadcast }: Props = $props();
</script>

<!-- It plays loops, so no song ends. -->
{#if !report}
  <Setting title="When a song ends">
    <Choices
      label="When a song ends"
      options={[
        { value: 'end', label: 'Play to the end' },
        { value: 'cooldown', label: 'Leave when it cools down' },
      ]}
      chosen={leaving}
      onchoose={onleaving}
    />
    <p>Songs that fit together overlap in any case. This is for the others.</p>
  </Setting>
{/if}
{#if broadcast}
  <Speakers {broadcast} />
{/if}
{#if figure}
  <FigureChoice {figure} {onfigure} />
{/if}
<Help live={report !== null} />
{#if report}<p class="report">{nightReport(report)}</p>{/if}

<style>
  .report {
    margin-top: 28px;
  }
</style>
