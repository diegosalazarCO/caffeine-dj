<script lang="ts">
  import type { StudioView } from '../app/studio.ts';
  import type { SessionView } from '../app/view.ts';
  import type { Leaving } from '../core/deck.ts';
  import type { Track } from '../core/ports.ts';
  import Choices from './Choices.svelte';
  import type { Downloads } from './lib/downloads.svelte.ts';
  import { songs } from './lib/words.ts';
  import Playlists from './Playlists.svelte';
  import Settings from './Settings.svelte';
  import Sheet from './Sheet.svelte';
  import SongList from './SongList.svelte';

  interface Props {
    view: SessionView;
    mac: StudioView;
    downloads: Downloads;
    queued: readonly string[];
    onqueue: (track: Track) => void;
    onopen: (crateId: string) => void;
    onmixorder: (on: boolean) => void;
    onleaving: (leaving: Leaving) => void;
    onclose: () => void;
  }
  const props: Props = $props();
  const { view, mac, downloads, queued, onqueue, onopen, onmixorder, onleaving, onclose } =
    $derived(props);

  const PAGES = [
    { value: 'songs', label: 'Songs' },
    { value: 'playlists', label: 'Playlists' },
    { value: 'settings', label: 'Settings' },
  ] as const;
  let page = $state<(typeof PAGES)[number]['value']>('songs');

  const crates = $derived(view.crates);
  const open = $derived(crates.find(({ id }) => id === view.crateId));

  function show(crateId: string) {
    onopen(crateId);
    page = 'songs';
  }
</script>

<Sheet label="Songs" {page} {onclose}>
  {#snippet header()}
    <Choices label="Show" options={PAGES} chosen={page} onchoose={(chosen) => (page = chosen)} />
  {/snippet}
  {#if page === 'songs'}
    {#if open}
      <p>
        <b><bdi>{open.name}</bdi></b>, {songs(open.tracks.length)}. Tap one to hear it next.
      </p>
    {/if}
    <SongList {view} {queued} {onqueue} />
  {:else if page === 'playlists'}
    <Playlists {crates} crateId={view.crateId} {mac} {downloads} onopen={show} />
  {:else}
    <Settings {view} {onmixorder} {onleaving} />
  {/if}
</Sheet>

<style>
  p {
    margin-bottom: 10px;
  }
</style>
