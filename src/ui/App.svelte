<script lang="ts">
  import { MediaQuery } from 'svelte/reactivity';
  import type { Readable, Writable } from 'svelte/store';
  import { fade, fly } from 'svelte/transition';
  import { DEMO_MOODS } from '../app/demo.ts';
  import type { Broadcast } from '../app/broadcast.ts';
  import type { Board, Player } from '../app/player.ts';
  import type { StudioWatch } from '../app/studio.ts';
  import { LOST } from '../app/view.ts';
  import type { Wish } from '../core/wish.ts';
  import type { Track } from '../core/ports.ts';
  import BoardPads from './Board.svelte';
  import BoardPad from './BoardPad.svelte';
  import Controls from './Controls.svelte';
  import Crates from './Crates.svelte';
  import DjChoice from './DjChoice.svelte';
  import DjPads from './DjPads.svelte';
  import { Downloads } from './lib/downloads.svelte.ts';
  import { chosenFigure, designOf, FIGURES, type FigureName } from './leg/figures.ts';
  import Leg from './Leg.svelte';
  import {
    againLook,
    asleep,
    canLock,
    dropLook,
    guestLook,
    isFew,
    MORE_LOOK,
    type PadLook,
  } from './lib/board.ts';
  import { keyCommand, PRESETS } from './lib/keys.ts';
  import { HANDOVER, motion } from './lib/motion.ts';
  import { adviceFor } from './lib/mac.ts';
  import { chosenTiles } from './lib/moods.ts';
  import Pad from './Pad.svelte';
  import './page.css';
  import Songs from './Songs.svelte';
  import Start from './Start.svelte';
  import StudioSheet from './StudioSheet.svelte';
  import StudioStart from './StudioStart.svelte';

  interface Props {
    session: Player;
    /** The pads of the live Remixer. */
    board?: Board | null;
    /** The phone took the sound away, for a call or a pause on the lock screen. */
    interrupted: Readable<boolean>;
    /** The Mac that holds the owner's music. Null in the demo. */
    studio: Pick<StudioWatch, 'subscribe' | 'download'> | null;
    /** The way to other devices at home. Null in the demo. */
    broadcast?: Pick<Broadcast, 'subscribe' | 'start' | 'stop'> | null;
    /** The name of the figure that was chosen, or `auto`. */
    figure: Writable<string | undefined>;
  }
  const { session, board = null, interrupted, studio, broadcast = null, figure }: Props = $props();
  // It lasts as long as the page.
  // svelte-ignore state_referenced_locally
  const downloads = studio && new Downloads(studio);

  /** Room for the moods on the main screen. The choice of the DJ is above them. */
  const roomyForMoods = new MediaQuery('(min-width: 1100px) and (min-height: 760px)');
  const roomyForBoth = new MediaQuery('(min-width: 1100px) and (min-height: 808px)');
  /** The same for the genres of the live Remixer, below its other pads. On a phone they lie in three rows of five. */
  const roomyForGenres = new MediaQuery(
    '(min-width: 700px) and (min-height: 760px), (min-width: 340px) and (min-height: 770px)',
  );

  /** A few of them fit in the place of the button for all, on any page that has room for the pad `More`. */
  const roomyForFew = new MediaQuery('(min-width: 340px)');

  /** How soon a listing that failed is tried again. */
  const RETRY_MS = 5000;

  const HOW_TO_PLAY =
    'Tap a part to take it out or bring it in. Tap a song on the card to swap it.';

  let opening = $state(true);
  let building = $state(false);
  let keepsEffect = $state(false);
  let padHeight = $state(0);
  let showsCrates = $state(false);
  /** A pad of the board was pressed, so nobody has to explain them any more. */
  let hasPlayed = $state(false);
  /** Tapped, and still behind another track. */
  let queued = $state<string[]>([]);

  const view = $derived($session);
  const idle = $derived(view.phase === 'IDLE');
  const jam = $derived(view.jam);
  const roomy = $derived.by(() => {
    if (jam) return roomyForGenres.current || (isFew(jam.places) && roomyForFew.current);
    return (view.wish.remixer ? roomyForBoth : roomyForMoods).current;
  });
  const playing = $derived(!idle && !view.paused && !$interrupted);
  const canMixNext = $derived(playing && view.canMixNext);
  const audible = $derived(playing && view.live !== null);
  const mac = $derived(studio ? $studio : null);
  const offline = $derived(mac?.offline ?? false);
  const lost = $derived(offline || view.offline);

  async function openLibrary() {
    opening = true;
    // `Start` sees that there are no crates, and offers another try.
    await session.refresh().catch(console.error);
    opening = false;
  }
  void openLibrary();

  // The session asks again by the audio clock, which stands still until somebody presses Start Set.
  const unlisted = $derived(mac && idle && !opening && !offline && view.offline);
  $effect(() => {
    if (!unlisted) return;
    const timer = setTimeout(openLibrary, RETRY_MS);
    return () => clearTimeout(timer);
  });

  const chosen = $derived(chosenFigure($figure));
  /** The figure that is there now. On `auto` the DJ changes it. */
  // svelte-ignore state_referenced_locally
  let shown = $state<FigureName>(chosen === 'auto' ? FIGURES[0].name : chosen);
  let drawn = $state(false);

  const wish = (change: Partial<Wish>) => session.setWish(change);

  function togglePlay() {
    if (idle) session.start();
    else void session.setPaused(playing);
  }

  function mixNext() {
    if (canMixNext) session.mixNext();
  }

  function again() {
    if (jam?.again.canTap) board?.again();
  }

  function build(held: boolean) {
    if (held === building || (held && !audible)) return;
    building = held;
    session.holdBuild(held);
  }

  function queue(track: Track) {
    queued.push(track.id);
    session.queueNext(track);
  }

  $effect(() => {
    if (!audible) build(false);
  });
  $effect(() => {
    if (idle) showsCrates = false;
  });
  $effect(() => {
    const arrived = [view.live?.track.id, view.next?.track.id];
    if (queued.some((id) => arrived.includes(id)))
      queued = queued.filter((id) => !arrived.includes(id));
  });

  const isIn = (target: EventTarget | null, selector: string) =>
    target instanceof Element && target.closest(selector) !== null;
  const isText = (target: EventTarget | null) => isIn(target, 'input:not([type=radio])');
  const isControl = (target: EventTarget | null) => isIn(target, 'button, input');
  /** A key that is held presses once, or it would take a part out and bring it back many times in a second. */
  const isPress = ({ key, target }: KeyboardEvent) =>
    key === 'Enter'
      ? isIn(target, 'button')
      : key.startsWith('Arrow') && isIn(target, '[type=radio]');

  /** A click leaves the focus where it was, as in Safari, or Space would press that button again. */
  function onmousedown(event: MouseEvent) {
    // Without a focus on Start Set, browsers would draw the ring of a keyboard user around Pause.
    if (!idle && isControl(event.target) && !isText(event.target)) event.preventDefault();
  }

  function onkeydown(event: KeyboardEvent) {
    if (isText(event.target)) return;
    if (event.repeat && isPress(event)) event.preventDefault();
    if (event.key === ' ') {
      // It presses the button that has the focus, but not one that got it while Space was down.
      if (isControl(event.target) && !event.repeat) return;
      event.preventDefault();
    }
    const command = keyCommand(event);
    if (command === null) return;
    if (command === 'play') togglePlay();
    else if (command === 'mixNext') mixNext();
    else if (command === 'build') build(true);
    else if (command === 'again') again();
    else if (jam) {
      const place = jam.places[command - 1];
      if (place && canLock(place)) board?.lock(place.style);
    } else {
      const preset = PRESETS[command - 1];
      if (preset) session.setPreset(preset.value);
    }
  }

  function onkeyup(event: KeyboardEvent) {
    if (event.key.toLowerCase() === 'b') build(false);
  }
</script>

<svelte:window {onmousedown} {onkeydown} {onkeyup} onblur={() => build(false)} />
<svelte:document onvisibilitychange={() => build(false)} />

{#snippet choiceOfDj()}
  <div class="dj"><DjChoice live brief wish={view.wish} onwish={wish} /></div>
{/snippet}

{#snippet pads()}
  {#if jam && board}
    {const awake = (look: PadLook) => (jam.isAwake ? look : asleep(look))}
    <BoardPad strikes look={awake(guestLook(jam))} onpress={() => board.guest()} />
    <BoardPad strikes look={awake(dropLook(jam))} onpress={() => board.drop()} />
    <BoardPad strikes look={awake(againLook(jam))} shortcut="L" onpress={again} />
    <!-- Without room for the genres, their button opens the same. -->
    {#if roomy}
      <BoardPad look={MORE_LOOK} opens="dialog" onpress={() => (showsCrates = true)} />
    {/if}
  {/if}
{/snippet}

<main
  class={{ idle, live: jam && !idle, mixing: view.phase === 'TRANSITIONING' }}
  style:--beat={view.bpm && `${60 / view.bpm}s`}
>
  <header class="clear">
    <h1>caffeine-dj</h1>
    {#if view.live}
      <p>
        {#if view.locked}<span>Beats locked</span>{/if}
        {view.bpm === null ? '--' : view.bpm.toFixed(1)} BPM
      </p>
    {/if}
  </header>

  {#if idle && mac && downloads}
    <StudioStart
      {view}
      {mac}
      {board}
      {downloads}
      {opening}
      {lost}
      onwish={wish}
      onstart={() => session.start()}
      onretry={openLibrary}
    />
  {:else if idle}
    <Start
      {view}
      {board}
      {opening}
      {lost}
      onwish={wish}
      onstart={() => session.start()}
      onretry={openLibrary}
    />
  {:else}
    <!-- The start page does not cover the header, where the figure would show too early. -->
    <div class="figure" in:fade={motion(HANDOVER)}>
      <Leg
        {chosen}
        {view}
        {audible}
        pad={padHeight}
        hear={() => session.hear()}
        bind:shown
        bind:drawn
      />
    </div>
    <div class="songs">
      <Songs
        {view}
        {playing}
        message={view.message ?? (offline ? LOST : null)}
        compact={jam !== null}
      />
      {#if roomy && !jam}
        <div class="moods" inert={$interrupted}>
          <DjPads
            inOneRow
            {view}
            moods={mac ? undefined : DEMO_MOODS}
            listening={mac !== null && mac.status.measuring !== null}
            onwish={wish}
          />
        </div>
      {/if}
    </div>
    <div class="centre" bind:clientHeight={padHeight} inert={showsCrates || $interrupted}>
      <Pad
        enabled={audible}
        advice={mac && lost ? adviceFor(mac.status.maySync) : null}
        keep={keepsEffect && !jam}
        optional={jam !== null}
        first={jam && !hasPlayed ? HOW_TO_PLAY : null}
        hintsBelow={drawn && !designOf(shown).sparesWords}
        onmove={(x, y) => session.movePad(x, y)}
        onrelease={() => session.releasePad()}
      />
    </div>
    {#if jam && board}
      <div class="board" inert={showsCrates || $interrupted}>
        <BoardPads
          {jam}
          {board}
          canMix={canMixNext}
          onmix={mixNext}
          hasGenres={roomy}
          bare={!roomyForGenres.current}
          onplayed={() => (hasPlayed = true)}
          onmore={() => (showsCrates = true)}
        />
      </div>
    {/if}
    <div class="controls" inert={showsCrates || $interrupted}>
      <Controls
        {playing}
        {building}
        canBuild={audible}
        {canMixNext}
        preset={view.preset}
        live={jam ? { pads, aside: choiceOfDj } : undefined}
        chosen={roomy ? null : chosenTiles(view)}
        onplay={togglePlay}
        onbuild={build}
        onmixnext={mixNext}
        onpreset={(preset) => session.setPreset(preset)}
        oncrates={() => (showsCrates = true)}
        bind:keepsEffect
      />
    </div>
    {#if showsCrates}
      <div
        class="sheet"
        inert={$interrupted}
        transition:fly={motion({ y: 400, duration: 260, opacity: 1 })}
      >
        {#if mac && downloads}
          <StudioSheet
            {view}
            {mac}
            {board}
            {downloads}
            {broadcast}
            {queued}
            onqueue={queue}
            hasPads={!roomy}
            onwish={wish}
            onsearch={(text) => session.search(text)}
            onleaving={(leaving) => session.setLeaving(leaving)}
            figure={drawn ? chosen : null}
            onfigure={(name) => ($figure = name)}
            onclose={() => (showsCrates = false)}
          />
        {:else}
          <Crates
            {view}
            {board}
            {queued}
            onqueue={queue}
            hasPads={!roomy}
            onwish={wish}
            figure={drawn ? chosen : null}
            onfigure={(name) => ($figure = name)}
            onclose={() => (showsCrates = false)}
          />
        {/if}
      </div>
    {/if}
    {#if $interrupted}
      <button class="sheet resume" onclick={() => session.setPaused(false)}>
        <strong>Tap to resume</strong>
        The sound was interrupted
      </button>
    {/if}
  {/if}
</main>

<style>
  main {
    position: relative;
    /* Or the figure would be behind the background of the page as well. */
    isolation: isolate;
    display: grid;
    grid-template: auto auto minmax(0, 1fr) auto / minmax(0, 1fr);
    box-sizing: border-box;
    height: 100dvh;
    overflow: hidden;
    padding-top: env(safe-area-inset-top);
    -webkit-user-select: none;
    user-select: none;
    -webkit-touch-callout: none;
    -webkit-tap-highlight-color: transparent;
  }
  main.idle {
    grid-template: auto minmax(0, 1fr) / minmax(0, 1fr);
  }

  header {
    grid-area: 1 / 1;
    display: flex;
    justify-content: space-between;
    align-items: center;
    height: 48px;
    padding: 0 var(--right) 0 var(--left);
  }
  @media (max-height: 600px) {
    header {
      height: 36px;
    }
  }
  h1 {
    font-weight: 700;
    letter-spacing: -0.01em;
  }
  header span {
    margin-right: 0.5em;
    font-weight: 700;
  }

  /* Behind everything, from the top of the page down to the buttons. */
  .figure {
    position: relative;
    z-index: -1;
    grid-area: 1 / 1 / 4 / 2;
    /* A layer of its own: it is new in every frame, and what is in front of it need not be drawn again. */
    will-change: transform;
  }
  .songs {
    grid-area: 2 / 1;
  }
  .moods {
    --across: 100vw - var(--left) - var(--right);
    --down: 64px;
    margin-top: 20px;
    padding: 0 var(--right) 12px var(--left);
  }
  .centre {
    position: relative;
    container-type: size;
    grid-area: 3 / 1;
    display: grid;
    min-height: 0;
    padding: 8px var(--right) 4px var(--left);
  }
  .controls {
    grid-area: 4 / 1;
    padding: 8px var(--right) max(12px, env(safe-area-inset-bottom)) var(--left);
  }

  /*
   * The live Remixer. Its pads lie between the figure, which stands on them, and the buttons. On a wide page they lie on the
   * left, and the figure with its effect pad on the right.
   */
  .live {
    grid-template-rows: auto auto minmax(0, 1fr) auto auto;
  }
  .board {
    --gap: 5px;
    --high: clamp(46px, 6.4dvh, 76px);
    /* Two lines for a title, twice. */
    --song: calc(2 * max(51px, var(--high)) + var(--gap));
    --genres: clamp(97px, 17dvh, 160px);
    --few: clamp(48px, 8dvh, 76px);
    --columns: 7;
    --rows: 2;
    grid-area: 4 / 1;
    padding: 4px var(--right) 0 var(--left);
  }
  .live .controls {
    grid-row: 5;
  }
  .live .sheet {
    grid-row-end: 6;
  }
  /* Only a wide page has room for it, in the place of the choices of the Selector. */
  .dj {
    display: none;
  }
  /* A phone needs every line. The tempo moves in beside the name, and between the names while there are two. */
  @media (max-width: 699px), (max-height: 480px) {
    .live header {
      grid-row: 2;
      justify-content: end;
      height: 24px;
    }
    .mixing header {
      justify-content: center;
    }
    .live :is(header, .songs) {
      margin-top: 6px;
    }
    .live h1 {
      display: none;
    }
  }
  @media (max-width: 374px) {
    .mixing header span {
      display: none;
    }
  }
  /* Three rows, each as high as a thumb needs. */
  @media (max-width: 699px) {
    .board {
      --genres: 142px;
      --few: 48px;
      --columns: 5;
      --rows: 3;
    }
  }
  /* Five names beside each other need more than the narrowest phones have between the edges of the page. */
  @media (max-width: 359px) and (min-height: 770px) {
    .board {
      padding-inline: 12px;
    }
  }
  @media (max-height: 480px) {
    .board {
      --high: 46px;
      /* Both rows and the gap between them. */
      --song: minmax(93px, 1fr);
    }
  }
  /* On the smallest phone two lines have to fit there. */
  @media (max-height: 600px) {
    .live .centre {
      padding-block: 0;
    }
  }
  /* The lowest windows, such as Safari on a small phone held sideways, have to the pixel what thumbs need. */
  @media (max-height: 360px) {
    .live :is(header, .songs) {
      margin-top: 0;
    }
    .live .controls {
      padding-block: 4px max(4px, env(safe-area-inset-bottom));
    }
    .board {
      --gap: 4px;
      --high: 44px;
      --song: minmax(92px, 1fr);
      padding-top: 0;
    }
  }
  @media (min-width: 700px) and (min-height: 600px) {
    .board {
      --gap: 8px;
    }
  }
  @media (min-width: 900px) and (min-height: 700px) and (min-aspect-ratio: 1) {
    .live {
      grid-template: auto auto minmax(0, 1fr) auto / repeat(2, minmax(0, 1fr));
    }
    .live > :is(header, .songs, .controls) {
      grid-column: 1 / 3;
    }
    .live .controls {
      grid-row: 4;
    }
    .live > :is(.figure, .centre) {
      grid-column: 2;
    }
    .board {
      --high: minmax(44px, 1fr);
      --song: minmax(96px, 1fr);
      --genres: minmax(96px, 1fr);
      --few: minmax(48px, 1fr);
      --share: 10fr 17fr 12fr;
      grid-area: 3 / 1;
      padding: 8px 0 8px var(--left);
    }
    .live .sheet {
      grid-area: 3 / 1 / 5 / 3;
    }
  }
  /* Seven names beside each other need more than half of a narrow page. */
  @media (min-width: 900px) and (max-width: 1035px) and (min-height: 760px) and (min-aspect-ratio: 1) {
    .live {
      grid-template-columns: 518px minmax(0, 1fr);
    }
  }
  /* From here on, the buttons leave it a place beside them. */
  @media (min-width: 1000px) and (min-height: 700px) and (min-aspect-ratio: 1) {
    .dj {
      display: block;
    }
  }
  @media (min-width: 900px) and (min-height: 700px) and (max-height: 759px) and (min-aspect-ratio: 1) {
    .board {
      --share: 10fr 17fr auto;
    }
  }

  /* Leaves the songs in sight, so that a tap in the list answers there. */
  .sheet {
    grid-area: 3 / 1 / 5 / 2;
    z-index: 1;
    min-height: 0;
    background: var(--sheet);
  }
  /* The keyboard of a phone covers half the screen, so what was found needs all the rest. */
  @media (max-width: 699px), (max-height: 599px) {
    .sheet:has(:global(.finding)),
    .sheet:has(:global(.finding)) ~ .resume {
      grid-row: 1 / 5;
    }
  }
  @media (min-width: 700px) and (min-height: 600px) {
    .centre {
      padding-block: 16px 20px;
    }
    .controls {
      padding-bottom: 24px;
    }
  }

  .resume {
    display: grid;
    place-content: center;
    text-align: center;
  }
  .resume strong {
    font-size: clamp(44px, 9vw, 96px);
    line-height: 1.1;
    letter-spacing: -0.03em;
  }
  .resume:focus-visible {
    outline-offset: -8px;
  }
</style>
