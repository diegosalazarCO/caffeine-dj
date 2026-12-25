<script lang="ts">
  import type { Broadcast } from '../app/broadcast.ts';
  import Setting from './Setting.svelte';
  import { speakerHint } from './lib/speakers.ts';

  interface Props {
    broadcast: Pick<Broadcast, 'subscribe' | 'start' | 'stop'>;
  }
  const { broadcast }: Props = $props();
  let copied = $state(false);

  async function share(url: string) {
    // It rejects when the listener changes their mind.
    // Not every browser has it, whatever the types say.
    if (typeof navigator.share === 'function') return navigator.share({ url }).catch(() => {});
    await navigator.clipboard.writeText(url);
    copied = true;
  }
</script>

<Setting title="Speakers">
  <p>{speakerHint(navigator)}</p>
  <p>
    {#if $broadcast.link}
      <!-- No link to tap: a phone plays one page at a time, so opening it here would pause the DJ. -->
      Open this on another device in your Wi-Fi. It plays a few seconds behind.
      <b>{$broadcast.link}</b>
    {:else}
      Or broadcast: other phones, computers and TVs in your Wi-Fi hear this too.
    {/if}
  </p>
  <div class="buttons">
    {#if $broadcast.link}
      <button class="link" type="button" onclick={() => share($broadcast.link!)}>
        {copied ? 'Link copied' : 'Share link'}
      </button>
      <button class="link" type="button" onclick={() => broadcast.stop()}>Stop</button>
    {:else}
      <button
        class="link"
        type="button"
        disabled={$broadcast.state === 'starting'}
        onclick={() => {
          copied = false;
          void broadcast.start();
        }}
      >
        Broadcast
      </button>
    {/if}
  </div>
  <p role="status">{$broadcast.problem ?? ''}</p>
</Setting>

<style>
  p:not(:empty) {
    margin-top: 8px;
  }
  b {
    display: block;
    overflow-wrap: anywhere;
    -webkit-user-select: text;
    user-select: text;
  }
  .buttons {
    display: flex;
    gap: 24px;
    margin-top: 4px;
  }
</style>
