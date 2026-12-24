<script lang="ts">
  import type { Snippet } from 'svelte';

  interface Props {
    title: string;
    children: Snippet;
  }
  const { title, children }: Props = $props();
</script>

<section>
  <h2>{title}</h2>
  {@render children()}
</section>

<style>
  section {
    --choice-gap: 20px;
    --choice-wrap: wrap;
    margin-bottom: 28px;
  }
  /* The header of the sheet has a space of its own. */
  :global(:not(header)) + section {
    margin-top: 28px;
  }
  h2 {
    font-size: 20px;
    font-weight: 700;
    letter-spacing: -0.02em;
  }
</style>
