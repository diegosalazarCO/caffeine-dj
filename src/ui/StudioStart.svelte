<script lang="ts">
  import type { StudioView } from '../app/studio.ts';
  import type { SessionView } from '../app/view.ts';
  import type { StyleId } from '../core/jam/loops.ts';
  import { cratesFor, cratesOfDj, type Wish } from '../core/wish.ts';
  import type { Downloads } from './lib/downloads.svelte.ts';
  import { isNearlyFull } from '../core/bridge-api.ts';
  import { adviceFor } from './lib/mac.ts';
  import { grouped } from './lib/words.ts';
  import MacWork from './MacWork.svelte';
  import Plug from './Plug.svelte';
  import StartBay from './StartBay.svelte';
  import StartPage from './StartPage.svelte';
  import Storage from './Storage.svelte';

  interface Props {
    view: SessionView;
    mac: StudioView;
    downloads: Downloads;
    opening: boolean;
    /** The songs cannot be had right now. */
    lost: boolean;
    onwish: (change: Partial<Wish>) => void;
    /** A style was picked for the live Remixer. */
    onstyle: (style: StyleId) => void;
    onstart: () => void;
    onretry: () => void;
  }
  const { view, mac, downloads, opening, lost, onwish, onstyle, onstart, onretry }: Props =
    $props();

  const status = $derived(mac.status);
  const onMac = $derived(status.maySync);
  const running = $derived(status.sync?.state === 'running' ? status.sync : null);
  const measuring = $derived(status.measuring);
  const filled = $derived(view.crates.filter(({ tracks }) => tracks.length));
  const hasPads = $derived(!lost && (opening || filled.length > 0));
  const allLeftOut = $derived.by(() => {
    const own = cratesOfDj(view.crates, view.wish);
    return own.length > 0 && !cratesFor(own, view.wish).length;
  });
  const promise = $derived.by(() => {
    if (lost) return onMac ? 'The studio has stopped.' : 'Your Mac does not answer.';
    if (hasPads && view.jam) return 'Pick a style, or just start.';
    if (hasPads && view.wish.remixer?.on) return 'Pick a mix, or just start.';
    if (hasPads) return 'Pick a mood, or just start.';
    if (running) return 'Your first playlist is on its way.';
    return onMac ? 'Add your first playlist.' : 'Add a playlist on your Mac, and it shows up here.';
  });
</script>

<StartPage {promise}>
  {#snippet note()}
    <div class={{ kept: hasPads }}>
      <p role="status">
        {#if lost}
          {adviceFor(onMac)}
        {:else if filled.length}
          {view.message}
        {/if}
      </p>
      {#if hasPads && allLeftOut}
        <button class="link" onclick={() => onwish({ leftOut: [] })}>Use all playlists</button>
      {:else if hasPads && !view.jam && measuring && (!view.message || !view.songs)}
        <p>
          Still listening to your songs: {grouped(measuring.done)} of {grouped(measuring.total)}.
          {#if view.canStart}You can start already.{/if}
        </p>
      {/if}
    </div>
    {#if !lost && !hasPads}
      <div class="first"><MacWork {mac} {downloads} crates={view.crates} /></div>
    {/if}
  {/snippet}

  {#if lost}
    <div class="retry">
      <Plug everywhere goesIn={false} disabled={opening} onclick={onretry}>
        {opening ? 'Trying…' : 'Try again'}
      </Plug>
    </div>
  {:else if hasPads}
    <StartBay
      {view}
      {opening}
      looking="Looking for your songs…"
      listening={measuring !== null}
      footed={onMac}
      {onwish}
      {onstyle}
      {onstart}
    />
    {#if onMac}
      <div class="foot">
        <MacWork {mac} {downloads} crates={view.crates} folded />
        {#if isNearlyFull(status)}<Storage {status} />{/if}
      </div>
    {/if}
  {/if}
</StartPage>

<style>
  .retry {
    margin-bottom: max(12vh, env(safe-area-inset-bottom));
  }
  .first {
    margin-top: 3vh;
  }
  /* Room for what the Mac may have to say, or the pads would move under the finger. */
  .kept {
    display: flex;
    flex-wrap: wrap;
    place-content: start;
    align-items: baseline;
    column-gap: 16px;
    height: 40px;
    margin-top: -10px;
    text-wrap: balance;
  }

  /* As high as a thumb needs, and still on the line of the words. */
  .kept .link {
    margin: -14px 0;
  }

  .foot {
    display: grid;
    gap: 16px 80px;
    padding: 8px var(--right) max(8px, env(safe-area-inset-bottom)) var(--left);
  }

  /* A Mac at 200 %. The moods need the room, and the sheet has all of this too. */
  @media (max-height: 400px) {
    .foot {
      display: none;
    }
  }
  @media (min-width: 700px), (orientation: landscape) {
    .kept {
      height: 20px;
    }
  }
  @media (min-width: 700px) and (min-height: 600px) {
    .foot {
      grid-template-columns: repeat(2, minmax(0, 1fr));
      align-items: start;
      box-sizing: border-box;
      min-height: 168px;
    }
  }
</style>
