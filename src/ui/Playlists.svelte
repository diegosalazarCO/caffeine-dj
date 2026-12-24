<script lang="ts">
  import type { StudioView } from '../app/studio.ts';
  import { isInSection, isRemix, SECTION } from '../core/wish.ts';
  import { isNearlyFull } from '../core/bridge-api.ts';
  import type { Crate } from '../core/ports.ts';
  import { describeDownload, type Downloads } from './lib/downloads.svelte.ts';
  import { hasWork } from './lib/mac.ts';
  import { grouped, songs } from './lib/words.ts';
  import MacWork from './MacWork.svelte';
  import Row from './Row.svelte';
  import Storage from './Storage.svelte';

  interface Props {
    crates: readonly Crate[];
    /** Ids of those whose songs should not come. */
    leftOut: readonly string[];
    /** Only the playlists of the section are playing, and `leftOut` is about them. */
    onlySection?: boolean;
    /** The live Remixer plays, which has nothing to do with them. */
    forSelector?: boolean;
    mac: StudioView;
    downloads: Downloads;
    onleaveout: (leftOut: string[]) => void;
  }
  const {
    crates,
    leftOut,
    onlySection = false,
    forSelector = false,
    mac,
    downloads,
    onleaveout,
  }: Props = $props();

  const status = $derived(mac.status);
  const download = $derived(describeDownload(mac, downloads.asking));
  const busy = $derived(download?.step === 'opening' || download?.step === 'running');

  function detailOf({ name, tracks }: Crate): string {
    const count = songs(tracks.length);
    if (download?.step !== 'running' || download.crate !== name) return count;
    if (!download.total) return `${count}, downloading`;
    return `${count}, downloading ${grouped(download.done)} of ${grouped(download.total)}`;
  }

  function toggle(id: string) {
    const isOut = leftOut.includes(id);
    onleaveout(isOut ? leftOut.filter((other) => other !== id) : [...leftOut, id]);
  }
</script>

<div class="page">
  <div class={{ work: hasWork(status) }}><MacWork {mac} {downloads} {crates} /></div>
  <div class="list">
    <p>
      {#if onlySection}
        {SECTION.label} is on, and has switches of its own. The usual ones come back when it is off.
      {:else if forSelector}
        The Selector mixes from these.
      {:else}
        Your moods are mixed from these.
      {/if}
      Switch off what you do not want to hear.
    </p>
    <ul>
      <!-- A remix is chosen where the DJ is. -->
      {#each crates.filter((crate) => !isRemix(crate)) as crate (crate.id)}
        {const isOut = $derived(leftOut.includes(crate.id))}
        {const isElsewhere = $derived(onlySection && !isInSection(crate))}
        <Row
          title={crate.name}
          status={isElsewhere ? `Not in ${SECTION.label}` : isOut ? 'Left out' : null}
          detail={detailOf(crate)}
          checked={!isElsewhere && !isOut}
          disabled={isElsewhere}
          onclick={() => toggle(crate.id)}
        >
          {#if status.maySync && crate.playlistUrl}
            {const wish = $derived(crate.isMix ? 'Get more songs' : 'Get new songs')}
            <button
              class="link"
              aria-label="{wish} for {crate.name}"
              aria-disabled={busy}
              onclick={() => !busy && downloads.ask({ url: crate.playlistUrl!, crate: crate.name })}
            >
              {wish}
            </button>
          {/if}
        </Row>
      {/each}
    </ul>
  </div>
  <div class={['storage', { full: isNearlyFull(status) }]}>
    <Storage {status} />
    {#if !status.maySync}<p>To add a playlist, open the studio on your Mac.</p>{/if}
  </div>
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
