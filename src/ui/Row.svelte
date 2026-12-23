<script lang="ts">
  import type { Snippet } from 'svelte';

  interface Props {
    title: string;
    /** In a word, what it is doing. */
    status: string | null;
    detail: string;
    /** The one that is playing. */
    current?: boolean;
    /** A press would change nothing. */
    disabled: boolean;
    onclick: () => void;
    /** What else can be done with it. */
    children?: Snippet;
  }
  const { title, status, detail, current = false, disabled, onclick, children }: Props = $props();
</script>

<li>
  <!-- Not `disabled`: that would take the focus away, and Escape with it. -->
  <button
    aria-disabled={disabled}
    aria-current={current || undefined}
    onclick={() => !disabled && onclick()}
  >
    <strong>{title}</strong>
    <span>
      {#if status}<b>{status}</b>{/if}
      {detail}
    </span>
  </button>
  {@render children?.()}
</li>

<style>
  li {
    display: flex;
    align-items: center;
    gap: 16px;
    border-top: 1.5px solid var(--ink);
  }
  button {
    flex: 1;
    min-width: 0;
    padding: 10px 0;
  }
  button[aria-disabled='true'] {
    cursor: default;
  }
  /* Never cut off: this is where the artists get their credit. */
  strong,
  span {
    display: block;
    overflow-wrap: anywhere;
  }
  strong {
    font-size: 20px;
    line-height: 1.15;
    letter-spacing: -0.02em;
  }
  b {
    margin-right: 0.35em;
  }
  @media (min-width: 700px) and (min-height: 600px) {
    button {
      display: grid;
      grid-template-columns: minmax(0, 1.2fr) minmax(0, 1fr);
      align-items: baseline;
      column-gap: 40px;
      padding: 14px 0;
    }
    li {
      gap: 40px;
    }
    strong {
      font-size: 32px;
      letter-spacing: -0.03em;
    }
  }
</style>
