<script lang="ts">
  import type { Leaving } from '../core/deck.ts';
  import Choices from './Choices.svelte';
  import Help from './Help.svelte';

  interface Props {
    leaving: Leaving;
    onleaving: (leaving: Leaving) => void;
  }
  const { leaving, onleaving }: Props = $props();
</script>

<section>
  <h2>When a song ends</h2>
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
</section>
<Help />

<style>
  section {
    --choice-gap: 20px;
    --choice-wrap: wrap;
    margin-bottom: 28px;
  }
  h2 {
    font-size: 20px;
    font-weight: 700;
    letter-spacing: -0.02em;
  }
</style>
