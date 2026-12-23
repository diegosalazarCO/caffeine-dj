<script lang="ts">
  import { onMount, type Snippet } from 'svelte';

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
  onMount(() => {
    const opener = document.activeElement;
    sheet.focus();
    return () => opener instanceof HTMLElement && opener.focus();
  });

  $effect(() => {
    if (!page) return;
    // What had the focus may have been on the page before, and Escape has to reach the sheet.
    if (!sheet.contains(document.activeElement)) sheet.focus();
    sheet.scrollTop = 0;
    // After an evening the song that plays is far down, and those before it are over.
    const current = sheet.querySelector('[aria-current]')?.getBoundingClientRect();
    const { top, bottom, height } = sheet.getBoundingClientRect();
    if (current && current.bottom > bottom) sheet.scrollTop = current.top - top - height / 3;
  });
</script>

<div
  class="sheet"
  role="dialog"
  aria-label={label}
  tabindex="-1"
  bind:this={sheet}
  onkeydown={({ key }) => key === 'Escape' && onclose()}
>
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
