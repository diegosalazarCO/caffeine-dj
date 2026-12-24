<script lang="ts">
  import type { Wish } from '../core/wish.ts';
  import Choices from './Choices.svelte';
  import { DJS, type Dj } from './lib/remixes.ts';

  interface Props {
    wish: Wish;
    onwish: (change: Partial<Wish>) => void;
  }
  const { wish, onwish }: Props = $props();

  const dj = $derived<Dj>(wish.remixer?.on ? 'remixer' : 'selector');
  function choose(chosen: Dj) {
    onwish({ remixer: { chosen: [], ...wish.remixer, on: chosen === 'remixer' } });
  }
</script>

<div class="dj">
  <Choices label="DJ" options={DJS} chosen={dj} onchoose={choose} />
  <p>{DJS.find(({ value }) => value === dj)!.does}</p>
</div>

<style>
  .dj {
    --choice-gap: 20px;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    column-gap: 20px;
    height: 76px;
    font-size: 20px;
  }
  p {
    flex-basis: 100%;
    margin-top: -6px;
    font-size: 15px;
    white-space: nowrap;
  }
  @media (min-width: 700px), (orientation: landscape) {
    .dj {
      flex-wrap: nowrap;
      height: 48px;
    }
    p {
      flex-basis: auto;
      margin: 0;
    }
  }
</style>
