<script lang="ts">
  import type { Broadcast } from '../app/broadcast.ts';
  import type { Board } from '../app/player.ts';
  import type { StudioView } from '../app/studio.ts';
  import type { SessionView } from '../app/view.ts';
  import type { Wish } from '../core/wish.ts';
  import type { Leaving } from '../core/deck.ts';
  import type { Track } from '../core/ports.ts';
  import Choices from './Choices.svelte';
  import type { ChosenFigure } from './leg/figures.ts';
  import type { Downloads } from './lib/downloads.svelte.ts';
  import DjChoice from './DjChoice.svelte';
  import DjPads from './DjPads.svelte';
  import Genres from './Genres.svelte';
  import { parts, songs } from './lib/words.ts';
  import PadGrid from './PadGrid.svelte';
  import Playlists from './Playlists.svelte';
  import Settings from './Settings.svelte';
  import Sheet from './Sheet.svelte';
  import SongList from './SongList.svelte';

  interface Props {
    view: SessionView;
    mac: StudioView;
    /** The pads of the live Remixer. */
    board: Board | null;
    downloads: Downloads;
    broadcast: Pick<Broadcast, 'subscribe' | 'start' | 'stop'> | null;
    queued: readonly string[];
    /** They are not on the main screen. */
    hasPads: boolean;
    onwish: (change: Partial<Wish>) => void;
    onsearch: (text: string) => readonly Track[];
    onqueue: (track: Track) => void;
    onleaving: (leaving: Leaving) => void;
    /** Null where none can be drawn. */
    figure: ChosenFigure | null;
    onfigure: (figure: ChosenFigure) => void;
    onclose: () => void;
  }
  const props: Props = $props();
  const {
    view,
    mac,
    board,
    downloads,
    broadcast,
    queued,
    hasPads,
    onwish,
    onsearch,
    onqueue,
    onleaving,
    figure,
    onfigure,
    onclose,
  } = $derived(props);

  type Page = 'songs' | 'playlists' | 'settings';
  const pages = $derived<{ value: Page; label: string }[]>([
    {
      value: 'songs',
      label: hasPads ? (view.jam ? 'Genres' : 'Moods') : view.jam ? 'Parts' : 'Songs',
    },
    { value: 'playlists', label: 'Playlists' },
    { value: 'settings', label: 'Settings' },
  ]);
  let page = $state<Page>('songs');

  /** Looking through 5,000 songs takes longer than a frame, so the letters come first. */
  const PAUSE_MS = 80;
  let wanted = $state('');
  let asked = $state('');
  let inField = $state(false);
  let find = $state<HTMLElement>();
  /** The moods make room for what is found. */
  const finding = $derived(inField || wanted !== '');
  const found = $derived(asked.trim() ? onsearch(asked) : null);
  $effect(() => {
    const text = wanted;
    const timer = setTimeout(() => (asked = text), text ? PAUSE_MS : 0);
    return () => clearTimeout(timer);
  });

  function stopFinding() {
    wanted = '';
    // The field loses the focus, and the sheet keeps it.
    find?.closest<HTMLElement>('[role=dialog]')?.focus();
  }

  function onkeydown(event: KeyboardEvent) {
    if (event.key === 'Escape' && wanted) {
      // Only the next one closes the sheet.
      event.stopPropagation();
      event.preventDefault();
      stopFinding();
    }
  }

  function onsubmit(event: SubmitEvent) {
    event.preventDefault();
    // Puts the keyboard of a phone away.
    find?.querySelector('input')?.blur();
  }
</script>

<Sheet label={pages[0]!.label} {page} {onclose}>
  {#snippet header()}
    <Choices label="Show" options={pages} chosen={page} onchoose={(chosen) => (page = chosen)} />
  {/snippet}
  {#if page === 'songs' && view.jam && board}
    <!-- It plays parts and no songs, so there is nothing to look for. -->
    <DjChoice live wish={view.wish} {onwish} />
    {#if hasPads}
      <div class="genres">
        <Genres places={view.jam.places} onlock={(style) => board.lock(style)} />
      </div>
    {/if}
    <div class="grid"><PadGrid jam={view.jam} {board} /></div>
  {:else if page === 'songs'}
    {#if hasPads && !finding}
      <div class="pads">
        <DjPads {view} listening={mac.status.measuring !== null} {onwish} />
      </div>
    {/if}
    <form
      class={['find', { finding }]}
      role="search"
      bind:this={find}
      onfocusin={() => (inField = true)}
      onfocusout={({ relatedTarget }) => (inField = find!.contains(relatedTarget as Node | null))}
      {onsubmit}
    >
      <input
        class="field"
        type="search"
        placeholder="Find a song"
        aria-label="Find a song"
        autocomplete="off"
        autocapitalize="off"
        autocorrect="off"
        spellcheck="false"
        enterkeyhint="search"
        bind:value={wanted}
        {onkeydown}
      />
      {#if finding}
        <button class="link" type="button" onclick={stopFinding}>Cancel</button>
      {/if}
    </form>
    <p role="status">
      {#if found}{found.length ? 'Tap a song to hear it next.' : 'No song like that.'}{/if}
    </p>
    <!-- Not in the status, or a screen reader would read it out for every new song. -->
    {#if !found}
      <p>
        <b>Coming up</b>{view.songs
          ? ` from ${view.wish.remixer?.on ? parts(view.songs) : songs(view.songs)}`
          : ''}. Tap one to hear it next.
      </p>
    {/if}
    <SongList {view} {found} {queued} {onqueue} />
  {:else if page === 'playlists'}
    <Playlists
      crates={view.crates}
      leftOut={view.wish.leftOut}
      onlySection={view.jam ? view.wish.section?.on : view.section?.on}
      forSelector={view.jam !== null}
      {mac}
      {downloads}
      onleaveout={(leftOut) => onwish({ leftOut })}
    />
  {:else}
    <Settings
      leaving={view.leaving}
      {onleaving}
      {figure}
      {onfigure}
      report={view.jam?.report ?? null}
      {broadcast}
    />
  {/if}
</Sheet>

<style>
  .pads {
    --across: 100vw - var(--left) - var(--right);
    --down: 242px;
    margin: 4px 0 16px;
  }
  .genres {
    --gap: 6px;
    --columns: 4;
    --rows: 4;
    --genres: 228px;
    margin-top: 12px;
  }
  .grid {
    margin: 20px 0 4px;
  }
  .find {
    display: flex;
    align-items: center;
    gap: 16px;
    max-width: 560px;
    margin-top: 4px;
  }
  .field::placeholder {
    color: var(--quiet);
    opacity: 1;
  }
  .field::-webkit-search-cancel-button {
    display: none;
  }
  p:not(:empty) {
    margin: 12px 0 10px;
  }
  @media (min-width: 700px), (orientation: landscape) {
    .pads {
      --down: 118px;
    }
    .genres {
      --columns: 7;
      --rows: 2;
      --genres: 106px;
    }
  }
  @media (min-width: 700px) and (min-height: 600px) {
    .pads {
      --down: 170px;
    }
  }
</style>
