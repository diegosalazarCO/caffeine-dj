<script lang="ts">
  import type { SessionView } from '../app/view.ts';
  import type { Mood } from '../core/mood.ts';
  import type { Wish } from '../core/wish.ts';
  import DjChoice from './DjChoice.svelte';
  import MoodPads from './MoodPads.svelte';
  import RemixPads from './RemixPads.svelte';

  interface Props {
    view: SessionView;
    /** These are for the moods, see there. */
    moods?: readonly Mood[];
    opening?: boolean;
    listening?: boolean;
    inOneRow?: boolean;
    onwish: (change: Partial<Wish>) => void;
  }
  const { view, moods, opening, listening, inOneRow, onwish }: Props = $props();

  const remixes = $derived(view.wish.remixer?.on ?? false);
</script>

<!-- Without remixes there is one DJ, and nothing to choose. -->
{#if view.wish.remixer}<DjChoice wish={view.wish} {onwish} />{/if}
<div class="room">
  <!-- The moods keep their place, so that nothing moves under the finger that chose the other DJ. -->
  <div class={{ away: remixes }} inert={remixes}>
    <MoodPads {view} {moods} {opening} {listening} {inOneRow} {onwish} />
  </div>
  {#if remixes}<RemixPads {view} {inOneRow} {onwish} />{/if}
</div>

<style>
  .room {
    position: relative;
  }
  .away {
    visibility: hidden;
  }
</style>
