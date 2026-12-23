<script lang="ts">
  import { onMount } from 'svelte';
  import type { SessionView } from '../app/view.ts';
  import type { Track } from '../core/ports.ts';

  interface Props {
    view: SessionView;
    /** Ids of tracks that were tapped and wait behind another. */
    queued: readonly string[];
    onqueue: (track: Track) => void;
    onclose: () => void;
  }
  const { view, queued, onqueue, onclose }: Props = $props();

  const CREDITS = 'https://github.com/diegosalazarCO/caffeine-dj/blob/main/CREDITS.md';

  let sheet: HTMLElement;
  onMount(() => {
    const opener = document.activeElement;
    sheet.focus();
    return () => opener instanceof HTMLElement && opener.focus();
  });

  const rows = $derived(view.tracks.map((track) => ({ track, status: statusOf(track) })));

  /** What a track is doing already, so that tapping it again would change nothing. */
  function statusOf({ id }: Track): string | null {
    if (view.live?.track.id === id) return 'Playing';
    if (view.next?.track.id === id) return 'Next';
    return queued.includes(id) ? 'Queued' : null;
  }
</script>

<div
  class="sheet"
  role="dialog"
  aria-label="Songs"
  tabindex="-1"
  bind:this={sheet}
  onkeydown={({ key }) => key === 'Escape' && onclose()}
>
  <header>
    <p>Tap a song to hear it next.</p>
    <button onclick={onclose}>Close</button>
  </header>
  <ul>
    {#each rows as { track, status } (track.id)}
      <li>
        <!-- Not `disabled`: that would take the focus away, and Escape with it. -->
        <button aria-disabled={status !== null} onclick={() => status === null && onqueue(track)}>
          <strong>{track.title}</strong>
          <span>
            <!-- A tap on a song that failed is another try, so what went wrong is over. -->
            {#if status}<b>{status}</b>{/if}
            {(!status && view.problems.get(track.id)) || track.artist}
          </span>
        </button>
        {#if track.credit}
          <a href={track.credit.licenseUrl} target="_blank" rel="noopener license">
            {track.credit.license.replaceAll('-', ' ')}
          </a>
          <a
            href={track.credit.sourceUrl}
            target="_blank"
            rel="noopener"
            aria-label="Source of {track.title}"
          >
            Source
          </a>
        {/if}
      </li>
    {/each}
  </ul>
  <p>
    Every song here is free to share. We shortened and re-encoded them, and the app mixes them.
    <a href={CREDITS} target="_blank" rel="noopener">All credits</a>
  </p>
  <p>No sound? Turn it up, then close this page and open it again.</p>
  <p class="keys">
    Keys: space plays and pauses, N mixes next, B builds while you hold it, 1 to 3 choose how to
    mix.
  </p>
</div>

<style>
  .sheet {
    box-sizing: border-box;
    height: 100%;
    overflow-y: auto;
    overscroll-behavior: contain;
    padding: 0 var(--right) max(20px, env(safe-area-inset-bottom)) var(--left);
    outline: none;
  }
  header {
    position: sticky;
    top: 0;
    z-index: 1;
    display: flex;
    justify-content: space-between;
    align-items: center;
    padding: 8px 0;
    background: var(--blue);
  }
  header button {
    padding-left: 24px;
    font-weight: 700;
  }

  ul {
    margin-bottom: 20px;
    list-style: none;
  }
  li {
    display: flex;
    align-items: center;
    gap: 16px;
    border-top: 1.5px solid var(--ink);
  }
  li button {
    flex: 1;
    min-width: 0;
    padding: 10px 0;
  }
  li button[aria-disabled='true'] {
    cursor: default;
  }
  /* Never cut off: this is where the artists get their credit. */
  strong,
  span {
    display: block;
    overflow-wrap: anywhere;
  }
  strong {
    font-size: 20px;
    line-height: 1.15;
    letter-spacing: -0.02em;
  }
  b {
    margin-right: 0.35em;
  }
  li a {
    display: grid;
    align-items: center;
    min-height: 48px;
    white-space: nowrap;
  }
  p + p {
    margin-top: 8px;
  }

  .keys {
    display: none;
  }
  @media (hover: hover) {
    .keys {
      display: block;
    }
  }

  @media (min-width: 700px) and (min-height: 600px) {
    li a:first-of-type {
      min-width: 5em;
      justify-content: end;
    }
    li button {
      display: grid;
      grid-template-columns: minmax(0, 1.2fr) minmax(0, 1fr);
      align-items: baseline;
      column-gap: 40px;
      padding: 14px 0;
    }
    li {
      gap: 40px;
    }
    strong {
      font-size: 32px;
      letter-spacing: -0.03em;
    }
    p {
      font-size: 17px;
    }
  }
</style>
