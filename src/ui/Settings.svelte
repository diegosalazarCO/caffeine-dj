<script lang="ts">
  import type { SessionView } from '../app/view.ts';
  import type { Leaving } from '../core/deck.ts';
  import Choices from './Choices.svelte';
  import Help from './Help.svelte';

  interface Props {
    view: SessionView;
    onmixorder: (on: boolean) => void;
    onleaving: (leaving: Leaving) => void;
  }
  const { view, onmixorder, onleaving }: Props = $props();
</script>

<section>
  <h2>Order of the songs</h2>
  <Choices
    label="Order of the songs"
    options={[
      { value: 'mix', label: 'Best order for mixing' },
      { value: 'playlist', label: 'Playlist order' },
    ]}
    chosen={view.inMixOrder ? 'mix' : 'playlist'}
    onchoose={(order) => onmixorder(order === 'mix')}
  />
</section>
<section>
  <h2>When a song ends</h2>
  <Choices
    label="When a song ends"
    options={[
      { value: 'end', label: 'Play to the end' },
      { value: 'cooldown', label: 'Leave when it cools down' },
    ]}
    chosen={view.leaving}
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
