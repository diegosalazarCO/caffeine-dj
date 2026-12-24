<script lang="ts">
  import type { Leaving } from '../core/deck.ts';
  import Choices from './Choices.svelte';
  import FigureChoice from './FigureChoice.svelte';
  import Help from './Help.svelte';
  import type { FigureName } from './leg/figures.ts';
  import Setting from './Setting.svelte';

  interface Props {
    leaving: Leaving;
    onleaving: (leaving: Leaving) => void;
    /** Null where none can be drawn. */
    figure: FigureName | null;
    onfigure: (figure: FigureName) => void;
  }
  const { leaving, onleaving, figure, onfigure }: Props = $props();
</script>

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
{#if figure}
  <FigureChoice {figure} {onfigure} />
{/if}
<Help />
