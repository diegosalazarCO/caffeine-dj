<script lang="ts">
  import { MediaQuery } from 'svelte/reactivity';
  import type { Readable, Writable } from 'svelte/store';
  import { fade, fly } from 'svelte/transition';
  import { DEMO_MOODS } from '../app/demo.ts';
  import type { Session } from '../app/session.ts';
  import type { StudioWatch } from '../app/studio.ts';
  import { LOST } from '../app/view.ts';
  import type { Wish } from '../core/wish.ts';
  import type { Track } from '../core/ports.ts';
  import Controls from './Controls.svelte';
  import Crates from './Crates.svelte';
  import DjPads from './DjPads.svelte';
  import { Downloads } from './lib/downloads.svelte.ts';
  import { chosenFigure, designOf, FIGURES, type FigureName } from './leg/figures.ts';
  import Leg from './Leg.svelte';
  import { keyCommand } from './lib/keys.ts';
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
    session: Session;
    /** The phone took the sound away, for a call or a pause on the lock screen. */
    interrupted: Readable<boolean>;
    /** The Mac that holds the owner's music. Null in the demo. */
    studio: Pick<StudioWatch, 'subscribe' | 'download'> | null;
    /** The name of the figure that was chosen, or `auto`. */
    figure: Writable<string | undefined>;
  }
  const { session, interrupted, studio, figure }: Props = $props();
  // It lasts as long as the page.
  // svelte-ignore state_referenced_locally
  const downloads = studio && new Downloads(studio);

  /** Room for the moods on the main screen. The choice of the DJ is above them. */
  const roomyForMoods = new MediaQuery('(min-width: 1100px) and (min-height: 760px)');
  const roomyForBoth = new MediaQuery('(min-width: 1100px) and (min-height: 808px)');

  /** How soon a listing that failed is tried again. */
  const RETRY_MS = 5000;

  let opening = $state(true);
  let building = $state(false);
  let keepsEffect = $state(false);
  let padHeight = $state(0);
  let showsCrates = $state(false);
  /** Tapped, and still behind another track. */
  let queued = $state<string[]>([]);

  const view = $derived($session);
  const roomy = $derived((view.wish.remixer ? roomyForBoth : roomyForMoods).current);
  const idle = $derived(view.phase === 'IDLE');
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

  /** A click leaves the focus where it was, as in Safari, or Space would press that button again. */
  function onmousedown(event: MouseEvent) {
    // Without a focus on Start Set, browsers would draw the ring of a keyboard user around Pause.
    if (!idle && isControl(event.target) && !isText(event.target)) event.preventDefault();
  }

  function onkeydown(event: KeyboardEvent) {
    if (isText(event.target)) return;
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
    else session.setPreset(command);
  }

  function onkeyup(event: KeyboardEvent) {
    if (event.key.toLowerCase() === 'b') build(false);
  }
</script>

<svelte:window {onmousedown} {onkeydown} {onkeyup} onblur={() => build(false)} />
<svelte:document onvisibilitychange={() => build(false)} />

<main class={{ idle }}>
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
      <Songs {view} {playing} message={view.message ?? (offline ? LOST : null)} />
      {#if roomy}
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
        keep={keepsEffect}
        hintsBelow={drawn && !designOf(shown).sparesWords}
        onmove={(x, y) => session.movePad(x, y)}
        onrelease={() => session.releasePad()}
      />
    </div>
    <div class="controls" inert={showsCrates || $interrupted}>
      <Controls
        {playing}
        {building}
        canBuild={audible}
        {canMixNext}
        preset={view.preset}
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
            {downloads}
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

  /* Leaves the songs in sight, so that a tap in the list answers there. */
  .sheet {
    grid-area: 3 / 1 / 5 / 2;
    z-index: 1;
    min-height: 0;
    background: var(--blue);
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
