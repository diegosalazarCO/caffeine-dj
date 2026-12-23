<script lang="ts">
  import { tick } from 'svelte';
  import type { StudioView } from '../app/studio.ts';
  import type { SyncRequest } from '../core/bridge-api.ts';
  import type { Crate } from '../core/ports.ts';
  import { describeDownload, type Downloads } from './lib/downloads.svelte.ts';
  import { grouped } from './lib/words.ts';
  import Meter from './Meter.svelte';

  interface Props {
    mac: StudioView;
    downloads: Downloads;
    crates: readonly Crate[];
    /** The form waits behind a button. */
    folded?: boolean;
  }
  const { mac, downloads, crates, folded = false }: Props = $props();

  const id = $props.id();
  let unfolded = $state(false);
  let box: HTMLElement;
  let field = $state<HTMLInputElement>();
  let opener = $state<HTMLButtonElement>();

  const maySync = $derived(mac.status.maySync);
  const measuring = $derived(mac.status.measuring);
  const download = $derived(describeDownload(mac, downloads.asking));
  const busy = $derived(download?.step === 'opening' || download?.step === 'running');
  /** The Mac refused what was typed. It is still in the field, or was until somebody began to change it. */
  const refusedLink = $derived(
    mac.refusal !== null && !!downloads.latest && !downloads.latest.crate,
  );
  const refused = $derived(refusedLink && downloads.link.trim() === downloads.latest?.url);
  /**
   * What to ask for once more, unless somebody has opened the form to ask for something else. After a reload
   * only the playlist itself knows its address.
   */
  const again = $derived.by(() => {
    if (download?.step !== 'failed' || refusedLink || unfolded) return null;
    const crate = crates.find(({ name }) => name === download.crate);
    return (
      downloads.latest ??
      (crate?.playlistUrl ? { url: crate.playlistUrl, crate: crate.name } : null)
    );
  });

  function ask(request: SyncRequest) {
    // What was pressed goes away, and the focus would go with it.
    box.focus();
    return downloads.ask(request);
  }

  async function submit(event: SubmitEvent) {
    event.preventDefault();
    const url = downloads.link.trim();
    if (!url) return field?.focus();
    downloads.link = url;
    if (await ask({ url })) unfolded = false;
  }

  async function fold(on: boolean) {
    unfolded = !on;
    await tick();
    (on ? opener : field)?.focus();
  }
</script>

<div class="work" tabindex="-1" bind:this={box}>
  <!-- Always there, so that a screen reader hears each step, but not each song. -->
  <p role="status" id="{id}-status" class={{ failed: download?.step === 'failed' && maySync }}>
    {#if download?.step === 'opening'}
      <b>Opening the playlist…</b>
    {:else if download?.step === 'running'}
      <b>Downloading <bdi>{download.crate}</bdi></b>
    {:else if download && maySync}
      {#if download.crate}<b><bdi>{download.crate}</bdi>:</b>{/if}
      {download.words}
    {/if}
  </p>
  {#if download?.step === 'running'}
    <p class="count">
      {#if download.total}{grouped(download.done)} of {grouped(download.total)}{/if}
    </p>
    <div class="wide"><Meter share={download.total ? download.done / download.total : 0} /></div>
    <p class="wide song">{download.song}</p>
  {/if}

  {#if maySync && !busy}
    {const closed = $derived(folded && !unfolded)}
    {#if again || closed}
      <div class="wide buttons">
        {#if again}
          <button class="solid" onclick={() => void ask(again)}>Try again</button>
        {/if}
        {#if closed}
          <button class="link" bind:this={opener} onclick={() => fold(false)}>
            Add a playlist
          </button>
        {/if}
      </div>
    {/if}
    {#if !closed}
      <form class="wide" novalidate onsubmit={submit}>
        <label for="{id}-link">Paste a YouTube Music playlist link</label>
        <p id="{id}-hint">YouTube, SoundCloud and Bandcamp work too.</p>
        <div>
          <input
            class="field"
            id="{id}-link"
            type="url"
            autocomplete="off"
            autocapitalize="off"
            spellcheck="false"
            aria-describedby="{id}-hint {id}-status"
            aria-invalid={refused}
            bind:this={field}
            bind:value={downloads.link}
          />
          <button class="solid">Download</button>
          {#if folded}
            <button class="link" type="button" onclick={() => fold(true)}>Cancel</button>
          {/if}
        </div>
      </form>
    {/if}
  {/if}

  <!-- The start page says it closer to the moods. -->
  {#if measuring && !folded}
    <p class="wide listening">
      Still listening to your songs: {grouped(measuring.done)} of {grouped(measuring.total)}
    </p>
  {/if}
</div>

<style>
  .work {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    align-items: baseline;
    column-gap: 16px;
    max-width: 560px;
    color: var(--ink);
    outline: none;
  }
  .wide {
    grid-column: 1 / -1;
  }
  [role='status'] {
    overflow-wrap: anywhere;
    /* The Mac writes more than one line, and may name something to copy. */
    white-space-collapse: preserve-breaks;
    -webkit-user-select: text;
    user-select: text;
  }
  /* What needs attention stands out by its weight. There is no second colour. */
  .failed {
    grid-column: 1 / -1;
    margin-bottom: 12px;
    padding: 12px 16px;
    border-radius: 6px;
    background: var(--ink);
    color: var(--page);
  }
  .song {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .song,
  .listening,
  form p {
    color: var(--quiet);
  }
  .song + .listening {
    margin-top: 8px;
  }

  .buttons {
    display: flex;
    gap: 24px;
  }
  .solid {
    padding: 0 20px;
  }
  label {
    font-size: 20px;
    font-weight: 700;
    letter-spacing: -0.02em;
  }
  .buttons + form {
    margin-top: 20px;
  }
  form > div {
    display: flex;
    gap: 12px;
    margin-top: 10px;
  }
</style>
