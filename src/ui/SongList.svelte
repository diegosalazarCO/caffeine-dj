<script lang="ts">
  import { untrack } from 'svelte';
  import type { SessionView } from '../app/view.ts';
  import { isSame } from '../core/lib/same.ts';
  import type { Track } from '../core/ports.ts';
  import { licenceName } from './lib/words.ts';
  import Row from './Row.svelte';

  interface Props {
    view: SessionView;
    /** What to list instead of the songs of the set. */
    found?: readonly Track[] | null;
    /** Ids of tracks that were tapped and wait behind another. */
    queued: readonly string[];
    /** Null: nobody can choose one, and the list only says whose they are. */
    onqueue: ((track: Track) => void) | null;
  }
  const { view, found = null, queued, onqueue }: Props = $props();

  // The view is new ten times a second, and there can be fifty rows. State that is set to what it
  // is already wakes nobody, while something derived makes every row look whether it has changed.
  let tracks = $state.raw(untrack(() => view.tracks));
  let live = $state<string>();
  let next = $state<string>();
  let problems = $state.raw<ReadonlyMap<string, string>>(new Map());
  $effect.pre(() => {
    tracks = view.tracks;
    live = view.live?.track.id;
    next = view.next?.track.id;
    const known = untrack(() => problems);
    if (!isSame([...view.problems], [...known])) problems = new Map(view.problems);
  });

  /** What a track is doing already, so that tapping it again would change nothing. */
  function statusOf({ id }: Track): string | null {
    if (live === id) return 'Playing';
    if (next === id) return 'Next';
    return queued.includes(id) ? 'Queued' : null;
  }
</script>

<ul>
  {#each found ?? tracks as track (track.id)}
    {const status = $derived(statusOf(track))}
    <!-- A tap on a song that failed is another try, so what went wrong is over. -->
    <Row
      title={track.title}
      {status}
      detail={(!status && problems.get(track.id)) || (track.artist ?? '')}
      current={live === track.id}
      disabled={status !== null}
      onclick={onqueue ? () => onqueue(track) : undefined}
    >
      {#if track.credit}
        <a href={track.credit.licenseUrl} target="_blank" rel="noopener license">
          {licenceName(track.credit.license)}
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
    </Row>
  {/each}
</ul>

<style>
  ul {
    margin-bottom: 20px;
    list-style: none;
  }
  a {
    display: grid;
    align-items: center;
    min-height: 48px;
    white-space: nowrap;
  }
  @media (min-width: 700px) and (min-height: 600px) {
    a:first-of-type {
      min-width: 5em;
      justify-content: end;
    }
  }
</style>
