<script lang="ts">
  import type { SessionView } from '../app/view.ts';
  import type { Track } from '../core/ports.ts';
  import Help from './Help.svelte';
  import Sheet from './Sheet.svelte';
  import SongList from './SongList.svelte';

  interface Props {
    view: SessionView;
    queued: readonly string[];
    onqueue: (track: Track) => void;
    onclose: () => void;
  }
  const { view, queued, onqueue, onclose }: Props = $props();

  const CREDITS = 'https://github.com/diegosalazarCO/caffeine-dj/blob/main/CREDITS.md';
</script>

<Sheet label="Songs" {onclose}>
  {#snippet header()}
    <p>Tap a song to hear it next.</p>
  {/snippet}
  <SongList {view} {queued} {onqueue} />
  <p>
    Every song here is free to share. We shortened and re-encoded them, and the app mixes them.
    <a href={CREDITS} target="_blank" rel="noopener">All credits</a>
  </p>
  <Help />
</Sheet>

<style>
  @media (min-width: 700px) and (min-height: 600px) {
    p {
      font-size: 17px;
    }
  }
</style>
