<script lang="ts">
  import type { StudioView } from '../app/studio.ts';
  import type { Crate } from '../core/ports.ts';
  import { describeDownload, type Downloads } from './lib/downloads.svelte.ts';
  import { hasWork, isNearlyFull } from './lib/mac.ts';
  import { songs } from './lib/words.ts';
  import MacWork from './MacWork.svelte';
  import Row from './Row.svelte';
  import Storage from './Storage.svelte';

  interface Props {
    crates: readonly Crate[];
    crateId: string | null;
    mac: StudioView;
    downloads: Downloads;
    onopen: (crateId: string) => void;
  }
  const { crates, crateId, mac, downloads, onopen }: Props = $props();

  const status = $derived(mac.status);
  const download = $derived(describeDownload(mac, downloads.asking));
  const busy = $derived(download?.step === 'opening' || download?.step === 'running');

  function detailOf({ name, tracks }: Crate): string {
    const count = songs(tracks.length);
    if (download?.step !== 'running' || download.crate !== name) return count;
    return `${count}, downloading ${download.done} of ${download.total}`;
  }
</script>

<div class="page">
  <div class={{ work: hasWork(status) }}><MacWork {mac} {downloads} {crates} /></div>
  <div class="list">
    <p>Tap a playlist, and its songs come next.</p>
    <ul>
      {#each crates as crate (crate.id)}
        <Row
          title={crate.name}
          status={crate.id === crateId ? 'Open' : null}
          detail={detailOf(crate)}
          disabled={!crate.tracks.length}
          onclick={() => onopen(crate.id)}
        >
          {#if status?.maySync && crate.playlistUrl}
            <button
              class="link"
              aria-label="Get new songs for {crate.name}"
              aria-disabled={busy}
              onclick={() => !busy && downloads.ask({ url: crate.playlistUrl!, crate: crate.name })}
            >
              Get new songs
            </button>
          {/if}
        </Row>
      {/each}
    </ul>
  </div>
  {#if status}
    <div class={['storage', { full: isNearlyFull(status) }]}>
      <Storage {status} />
      {#if !status.maySync}<p>To add a playlist, open the studio on your Mac.</p>{/if}
    </div>
  {/if}
</div>

<style>
  .page {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
  }
  .work,
  .list,
  .full {
    margin-bottom: 24px;
  }
  /* Not at the end of a long list, where nobody would see it. */
  .full {
    order: -1;
  }
  .list > p {
    margin-bottom: 10px;
  }
  .storage p {
    margin-top: 12px;
  }
  ul {
    list-style: none;
  }
  [aria-disabled='true'] {
    opacity: 0.5;
    cursor: default;
  }

  @media (min-width: 1000px) {
    .page {
      grid-template: auto 1fr / 400px minmax(0, 1fr);
      column-gap: 80px;
    }
    .list {
      grid-area: 1 / 2 / -1 / 3;
    }
  }
</style>
