<script lang="ts">
  import type { Snippet } from 'svelte';

  interface Props {
    title: string;
    /** In a word, what it is doing. */
    status: string | null;
    detail: string;
    /** The one that is playing. */
    current?: boolean;
    /** For a row that is a switch. */
    checked?: boolean;
    /** A press would change nothing. */
    disabled?: boolean;
    /** Without it there is nothing to press. */
    onclick?: () => void;
    /** What else can be done with it. */
    children?: Snippet;
  }
  const {
    title,
    status,
    detail,
    current = false,
    checked,
    disabled = false,
    onclick,
    children,
  }: Props = $props();
</script>

{#snippet words()}
  <strong>{title}</strong>
  <span>
    {#if status}<b>{status}</b>{/if}
    {detail}
  </span>
{/snippet}

<li>
  <!-- Not `disabled`: that would take the focus away. -->
  {#if onclick}
    <button
      class={['row', { switch: checked !== undefined }]}
      role={checked === undefined ? undefined : 'switch'}
      aria-checked={checked}
      aria-disabled={disabled}
      aria-current={current || undefined}
      onclick={() => !disabled && onclick()}
    >
      {@render words()}
      {#if checked !== undefined}<i class={{ checked }}></i>{/if}
    </button>
  {:else}
    <div class="row">{@render words()}</div>
  {/if}
  {@render children?.()}
</li>

<style>
  li {
    display: flex;
    align-items: center;
    gap: 16px;
    border-top: 1.5px solid var(--rule);
  }
  .row {
    flex: 1;
    min-width: 0;
    padding: 10px 0;
  }
  .row[aria-disabled='true'] {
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

  .switch {
    position: relative;
    padding-right: 64px;
  }
  i {
    position: absolute;
    top: 50%;
    right: 0;
    box-sizing: border-box;
    width: 48px;
    height: 28px;
    margin-top: -14px;
    border: 1.5px solid var(--ink);
    border-radius: 14px;
  }
  i::before {
    content: '';
    position: absolute;
    top: 4.5px;
    left: 5px;
    width: 16px;
    height: 16px;
    border-radius: 50%;
    background: var(--ink);
    transition: translate 120ms ease-out;
  }
  i.checked {
    background: var(--ink);
  }
  i.checked::before {
    background: var(--page);
    translate: 19px;
  }
  @media (min-width: 700px) and (min-height: 600px) {
    .row {
      display: grid;
      grid-template-columns: minmax(0, 1.2fr) minmax(0, 1fr);
      align-items: baseline;
      column-gap: 40px;
      padding-block: 14px;
    }
    li {
      gap: 40px;
    }
    strong {
      font-size: 32px;
      letter-spacing: -0.03em;
    }
  }
  @media (prefers-reduced-motion: reduce) {
    i::before {
      transition: none;
    }
  }
</style>
