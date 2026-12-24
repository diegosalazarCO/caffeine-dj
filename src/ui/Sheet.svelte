<script lang="ts">
  import { onMount, type Snippet } from 'svelte';
  import { focusOn, OPENER } from './lib/focus.ts';

  interface Props {
    label: string;
    /** The page that is open, when there are several. */
    page?: string;
    header: Snippet;
    children: Snippet;
    onclose: () => void;
  }
  const { label, page, header, children, onclose }: Props = $props();

  let sheet: HTMLElement;
  const isLost = () => document.activeElement === document.body;
  onMount(() => {
    const opener = document.activeElement as HTMLElement;
    sheet.focus();
    // What had the focus may be gone: another page is open, a row moved up, or a style went with its parts.
    const watch = new MutationObserver(() => isLost() && sheet.focus());
    watch.observe(sheet, { childList: true, subtree: true });
    return () => {
      watch.disconnect();
      if (!isLost()) return;
      // Where the other DJ plays now, that button is gone.
      if (opener.isConnected) opener.focus();
      else focusOn(OPENER);
    };
  });

  $effect(() => {
    if (page) sheet.scrollTop = 0;
  });
</script>

<!-- Wherever the focus is: a row that moves up in the list loses it. -->
<svelte:window onkeydown={({ key }) => key === 'Escape' && onclose()} />

<div class="sheet" role="dialog" aria-label={label} tabindex="-1" bind:this={sheet}>
  <header>
    {@render header()}
    <button onclick={onclose}>Close</button>
  </header>
  {@render children()}
</div>

<style>
  .sheet {
    /* Nothing is quieter than ink here: on the blue it has a contrast of 5.2, and grey only 2.1. */
    --quiet: var(--ink);
    --line: var(--ink);
    --on-line: var(--page);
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
  button {
    padding-left: 24px;
    font-weight: 700;
  }
</style>
