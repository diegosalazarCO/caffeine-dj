<script lang="ts">
  import type { StudioView } from '../app/studio.ts';
  import type { SessionView, Wish } from '../app/view.ts';
  import type { Downloads } from './lib/downloads.svelte.ts';
  import { isNearlyFull } from '../core/bridge-api.ts';
  import { adviceFor } from './lib/mac.ts';
  import { grouped, songs } from './lib/words.ts';
  import MacWork from './MacWork.svelte';
  import MoodPads from './MoodPads.svelte';
  import Plug from './Plug.svelte';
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
    onstart: () => void;
    onretry: () => void;
  }
  const { view, mac, downloads, opening, lost, onwish, onstart, onretry }: Props = $props();

  const status = $derived(mac.status);
  const onMac = $derived(status.maySync);
  const running = $derived(status.sync?.state === 'running' ? status.sync : null);
  const measuring = $derived(status.measuring);
  const filled = $derived(view.crates.filter(({ tracks }) => tracks.length));
  const hasPads = $derived(!lost && (opening || filled.length > 0));
  const allLeftOut = $derived(
    filled.length > 0 && filled.every(({ id }) => view.wish.leftOut.includes(id)),
  );
  const promise = $derived.by(() => {
    if (lost) return onMac ? 'The studio has stopped.' : 'Your Mac does not answer.';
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
      {:else if hasPads && !view.message && measuring}
        <p>
          Still listening to your songs: {grouped(measuring.done)} of {grouped(measuring.total)}.
          You can start already.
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
    <div class={['bay', { footed: onMac }]}>
      <div class="pads">
        <MoodPads
          chosen={view.wish.moods}
          counts={opening ? null : view.moods}
          listening={measuring !== null}
          onchoose={(moods) => onwish({ moods })}
        />
      </div>
      <Plug goesIn disabled={!view.canStart} onclick={onstart}>
        <span class="start">Start Set</span>
        <small>{opening ? 'Looking for your songs…' : songs(view.songs)}</small>
      </Plug>
    </div>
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
    height: 40px;
    margin-top: -10px;
    text-wrap: balance;
  }

  /* As high as a thumb needs, and still on the line of the words. */
  .kept .link {
    margin: -14px 0 -14px 16px;
  }

  /* The cables of the moods and the plug of Start Set go into one panel along the edge. */
  .bay {
    --rail: 5vw;
    --space: 8px;
    --foot: 0px;
    --safe: env(safe-area-inset-top) + env(safe-area-inset-bottom);
    --across: 100vw - var(--left) - var(--rail) - var(--space);
    /* All that is above and below the pads. */
    --rest: 312px;
    --down: 100dvh - var(--rest) - var(--foot) - (var(--safe));
    --lead: 5px;
    --plug: 88px;
    --plug-gap: 16px;
    --socket-gap: 0;
    --socket-radius: 0;
    position: relative;
    padding-bottom: env(safe-area-inset-bottom);
  }
  .bay::after {
    content: '';
    position: absolute;
    z-index: -1;
    inset: 0 0 0 auto;
    width: var(--rail);
    background: var(--blue);
  }
  .bay:has(:global(:disabled))::after {
    background: var(--pale);
  }
  .pads {
    overflow: clip;
    margin-right: var(--rail);
    padding: 4px 0 0 var(--left);
  }
  .start {
    white-space: nowrap;
  }
  small {
    font-size: 15px;
    font-weight: 400;
    letter-spacing: 0;
    white-space: nowrap;
  }
  .footed {
    --foot: 64px;
  }
  .foot {
    display: grid;
    gap: 16px 80px;
    padding: 8px var(--right) max(8px, env(safe-area-inset-bottom)) var(--left);
  }

  @media (max-height: 600px) {
    .bay {
      --rest: 256px;
      --plug: 72px;
      --plug-gap: 10px;
    }
  }
  /* A Mac at 200 %. The moods need the room, and the sheet has all of this too. */
  @media (max-height: 400px) {
    .footed {
      --foot: 0px;
    }
    .foot {
      display: none;
    }
  }
  @media (min-width: 700px), (orientation: landscape) {
    .kept {
      height: 20px;
    }
    .bay {
      --rail: 8vw;
      --space: 40px;
      --rest: 236px;
      --lead: 3px;
    }
  }
  @media (min-width: 700px) and (min-height: 600px) {
    .bay {
      --rest: 340px;
      --lead: 8px;
      --plug: 104px;
      --plug-gap: 20px;
    }
    .footed {
      --foot: 168px;
    }
    .foot {
      grid-template-columns: repeat(2, minmax(0, 1fr));
      align-items: start;
      box-sizing: border-box;
      min-height: 168px;
    }
  }
</style>
