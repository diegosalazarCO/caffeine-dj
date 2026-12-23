<script lang="ts">
  import type { StudioStatus } from '../core/bridge-api.ts';
  import { isNearlyFull } from '../core/bridge-api.ts';
  import { gigabytes } from './lib/words.ts';
  import Meter from './Meter.svelte';

  const { status }: { status: StudioStatus } = $props();
</script>

<div>
  <p>
    {#if isNearlyFull(status)}<b>Nearly full</b>{/if}
    {gigabytes(status.usedBytes)} of {gigabytes(status.limitBytes)} GB used
  </p>
  <Meter share={status.usedBytes / status.limitBytes} />
  {#if isNearlyFull(status)}
    <p>To make room, delete songs from the <span>DJ-Crates</span> folder on your Mac.</p>
  {/if}
</div>

<style>
  div {
    max-width: 560px;
  }
  b {
    margin-right: 0.25em;
    padding: 2px 8px;
    border-radius: 4px;
    background: var(--ink);
    color: var(--page);
  }
  span {
    white-space: nowrap;
  }
</style>
