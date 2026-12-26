<script lang="ts">
  import type { SessionView } from '../app/view.ts';
  import { toggledSection, type Wish } from '../core/wish.ts';
  import { MOODS, type Mood } from '../core/mood.ts';
  import { SECTION_TILE, TILES, toggled, type Tile } from './lib/moods.ts';
  import { grouped, songs } from './lib/words.ts';
  import TilePad from './TilePad.svelte';

  interface Props {
    view: SessionView;
    /** The moods there are. */
    moods?: readonly Mood[];
    /** The library is not there yet, so nobody knows how many songs a mood has. */
    opening?: boolean;
    /** The Mac has not heard every song yet, so a mood without songs may still get some. */
    listening?: boolean;
    /** All of them beside each other. */
    inOneRow?: boolean;
    onwish: (change: Partial<Wish>) => void;
  }
  const {
    view,
    moods = MOODS,
    opening = false,
    listening = false,
    inOneRow = false,
    onwish,
  }: Props = $props();

  const wish = $derived(view.wish);
  const counts = $derived(view.moods);
  const hasSection = $derived(view.section !== null);
  const sectionOn = $derived(view.section?.on ?? false);
  const sectionSongs = $derived(view.section?.songs ?? 0);

  interface Pad {
    readonly tile: Tile;
    readonly on: boolean;
    readonly count: number;
    /** What a press wishes for. */
    readonly change: () => Partial<Wish>;
    /** Not a mood: all of them are made of its songs while it is on. */
    readonly isSection?: true;
  }
  const pads = $derived<Pad[]>([
    ...moods.map((mood) => ({
      tile: TILES[mood],
      on: wish.moods.includes(mood),
      count: counts.get(mood) ?? 0,
      change: () => ({ moods: toggled(wish.moods, mood) }),
    })),
    ...(hasSection
      ? [
          {
            tile: SECTION_TILE,
            on: sectionOn,
            count: sectionSongs,
            change: () => toggledSection(wish),
            isSection: true as const,
          },
        ]
      : []),
  ]);

  /** What the moods leave free in the last row: three columns on a phone held upright, two rows elsewhere. */
  const free = $derived({ threes: (3 - (moods.length % 3)) % 3, twos: moods.length % 2 });
  /** The section fills that row on a phone, and has one of its own when there is no room in it. */
  const wide = $derived(hasSection ? free.threes || 3 : 0);
</script>

<div
  class={['pads', { row: inOneRow }]}
  role="group"
  aria-label="Moods"
  style:--count={moods.length}
  style:--wider={wide}
  style:--beside={hasSection ? 1 : 0}
>
  {#each pads as { tile, on, count, change, isSection }, i (tile.label)}
    {const none = $derived(!opening && !count)}
    {const counted = $derived(!opening && !(none && listening))}
    <div class={['place', { section: isSection }]} style:--i={i}>
      <!-- The section has switches of its own, which can be reached only while it is on. -->
      <TilePad
        {tile}
        {on}
        {none}
        pale={wish.moods.length > 0 && !on}
        canPress={on || !none || isSection === true}
        small={counted ? (count ? grouped(count) : 'None') : ''}
        spoken="{tile.label}{counted ? `, ${songs(count)}` : ''}"
        onpress={() => onwish(change())}
      />
    </div>
  {/each}
  {#if !inOneRow}
    <!-- Pads without a name, as on the real thing, so that the last row has no hole. -->
    {#each { length: 2 }, i}
      <i class={{ threes: !hasSection && i < free.threes, twos: i < free.twos }}></i>
    {/each}
  {/if}
</div>

<style>
  /*
   * The place around it says how much room there is, in `--across` and `--down`. Nothing in here depends on
   * a text, so no pad moves while songs arrive.
   */
  .pads {
    /* How many moods lie beside each other, and how many pads. */
    --moods: 3;
    --columns: var(--moods);
    --gap: 6px;
    --rows: round(up, (var(--count) + var(--wider)) / 3, 1);
    --wide: min((var(--across) + var(--gap)) / var(--columns) - var(--gap), 240px);
    --high: min((var(--down) + var(--gap)) / var(--rows) - var(--gap), var(--wide));
    display: grid;
    grid-template-columns: repeat(auto-fill, calc(var(--wide)));
    grid-auto-rows: calc(var(--high));
    gap: var(--gap);
    width: calc((var(--wide) + var(--gap)) * var(--columns) - var(--gap) + 1px);
  }
  .place,
  i {
    position: relative;
    min-width: 0;
  }
  .place {
    --column: mod(var(--i), var(--moods));
  }
  i {
    display: none;
    border-radius: 8px;
    background: var(--blank);
    box-shadow: inset 0 0 0 1.5px var(--rule);
  }
  /* As large as two pads, because it is not one more mood: it decides what all of them are made of. */
  .section {
    grid-column: span var(--wider);
  }
  .threes {
    display: block;
  }
  @media (min-width: 700px), (orientation: landscape) {
    .pads {
      --moods: round(up, var(--count) / 2, 1);
      --columns: calc(var(--moods) + var(--beside));
      --rows: 2;
      --gap: 10px;
    }
    .section {
      --column: var(--moods);
      grid-area: 1 / -2 / span 2 / -1;
    }
    .threes {
      display: none;
    }
    .twos {
      display: block;
    }
  }
  .row {
    --moods: var(--count);
    --rows: 1;
    --gap: 6px;
  }
  .row .section {
    grid-area: auto;
  }
</style>
