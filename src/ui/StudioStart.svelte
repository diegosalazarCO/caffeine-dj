<script lang="ts">
  import type { StudioView } from '../app/studio.ts';
  import type { SessionView } from '../app/view.ts';
  import type { Crate } from '../core/ports.ts';
  import type { Downloads } from './lib/downloads.svelte.ts';
  import { adviceFor, hasWork, isNearlyFull } from './lib/mac.ts';
  import { songs } from './lib/words.ts';
  import MacWork from './MacWork.svelte';
  import Plug from './Plug.svelte';
  import StartPage from './StartPage.svelte';
  import Storage from './Storage.svelte';

  interface Props {
    view: SessionView;
    mac: StudioView;
    downloads: Downloads;
    opening: boolean;
    /** The playlists cannot be had right now. */
    lost: boolean;
    onplay: (crateId: string) => void;
    onretry: () => void;
  }
  const { view, mac, downloads, opening, lost, onplay, onretry }: Props = $props();

  let tapped = $state<string | null>(null);

  const { status } = $derived(mac);
  const { crates } = $derived(view);
  const onMac = $derived(status?.maySync ?? false);
  const full = $derived(status !== null && isNearlyFull(status));
  const promise = $derived.by(() => {
    if (lost) return onMac ? 'The studio has stopped.' : 'Your Mac does not answer.';
    if (crates.length || opening) return 'Pick a playlist. It mixes itself.';
    if (status?.sync?.state === 'running') return 'Your first playlist is on its way.';
    return onMac ? 'Add your first playlist.' : 'Add a playlist on your Mac, and it shows up here.';
  });

  const plays = ({ tracks }: Crate) => tracks.some(({ id }) => !view.problems.has(id));
  /** The more songs, the thicker: from hair-thin to the cable of Start Set, in pixels. */
  const cable = ({ tracks }: Crate) => Math.min(10, Math.max(1.5, Math.sqrt(tracks.length) * 0.8));

  function play({ id }: Crate) {
    tapped = id;
    onplay(id);
  }
</script>

<StartPage {promise}>
  {#snippet note()}
    <p role="status">
      {#if lost}
        {adviceFor(onMac)}
      {:else if view.tracks.length}
        {view.message}
      {:else if opening}
        Looking for your playlists…
      {/if}
    </p>
    {#if !lost && !opening && !crates.length}
      <div class="first"><MacWork {mac} {downloads} {crates} /></div>
    {/if}
  {/snippet}

  {#if lost}
    <div class="retry">
      <Plug everywhere goesIn={false} disabled={opening} onclick={onretry}>
        {opening ? 'Trying…' : 'Try again'}
      </Plug>
    </div>
  {:else if crates.length}
    {const foot = $derived(hasWork(status) || full)}
    <ul class={{ foot }} style:--count={crates.length}>
      {#each crates as crate (crate.id)}
        <li style:--cable-width="{cable(crate)}px">
          <Plug goesIn={tapped === crate.id} disabled={!plays(crate)} onclick={() => play(crate)}>
            <bdi>{crate.name}</bdi>
            <small>{songs(crate.tracks.length)}</small>
          </Plug>
        </li>
      {/each}
    </ul>
    <div class={{ foot }}>
      <MacWork {mac} {downloads} {crates} folded />
      {#if status && full}<Storage {status} />{/if}
    </div>
  {/if}
</StartPage>

<style>
  .first {
    margin-top: 3vh;
  }
  .retry {
    margin-bottom: max(12vh, env(safe-area-inset-bottom));
  }

  ul {
    /* A few playlists get large plugs. Many get smaller ones, still large enough for a thumb, and scroll. */
    --plug: calc(clamp(72px, min(54dvh / var(--count), 24vw), 116px) - 12px);
    --cable-min: var(--left);
    --grip-pad: 5px;
    --socket-gap: 0;
    --socket-radius: 0;
    /* Less room below, the more there are. */
    --below: calc((4 - var(--count)) * 4dvh);
    overflow-y: auto;
    overscroll-behavior: contain;
    padding-bottom: max(16px, env(safe-area-inset-bottom), var(--below));
    scrollbar-color: var(--ink) var(--blue);
    list-style: none;
  }
  ul.foot {
    padding-bottom: max(0px, var(--below));
  }
  bdi {
    display: -webkit-box;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 3;
    line-clamp: 3;
    overflow: hidden;
    overflow-wrap: anywhere;
    /* Room for the tails of letters, in every script. */
    line-height: 1.25;
    margin-block: -0.08em -0.2em;
    padding-bottom: 0.15em;
  }
  small {
    font-size: 15px;
    font-weight: 400;
    line-height: 1.2;
    letter-spacing: 0;
  }
  div.foot {
    display: grid;
    gap: 16px;
    padding: 16px var(--right) max(16px, env(safe-area-inset-bottom)) var(--left);
  }
</style>
