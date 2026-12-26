<script lang="ts">
  import { prefersReducedMotion } from 'svelte/motion';
  import { MediaQuery } from 'svelte/reactivity';
  import { devicePixelRatio } from 'svelte/reactivity/window';
  import type { Sounding } from '../app/session.ts';
  import type { SessionView } from '../app/view.ts';
  import { Change } from './leg/change.ts';
  import { Cue } from './leg/cue.ts';
  import { Dancer } from './leg/dancer.ts';
  import { Figure } from './leg/figure.ts';
  import { designOf, figureAfter, type ChosenFigure, type FigureName } from './leg/figures.ts';
  import { Hearing } from './leg/hearing.ts';
  import { createPainter, type Painter } from './leg/painter.ts';

  interface Props {
    /** The figure that stays, or `auto`. */
    chosen: ChosenFigure;
    view: SessionView;
    /** There is sound to move to. */
    audible: boolean;
    /** How high the pad is, at the lower end of the room. */
    pad: number;
    /** What is heard at this moment. */
    hear: () => Sounding;
    /** The figure that is there now. */
    shown: FigureName;
    /** This browser can draw a figure. Without WebGL2 there is none, and the page is whole without it. */
    drawn: boolean;
  }
  let {
    chosen,
    view,
    audible,
    pad,
    hear,
    shown = $bindable(),
    drawn = $bindable(),
  }: Props = $props();

  /** Until the page has been laid out, it has no size. No screen is smaller than this. */
  const SMALLEST = 100;
  /** Nobody sees more, and a phone would have to work for it. */
  const MOST_PER_PIXEL = 3;
  /** A page that was away for longer goes on from where it was. */
  const LONGEST_FRAME_S = 0.1;
  /** The browser measures the lag anew all the time, and a little differently. It is followed this slowly. */
  const LAG_S = 0.5;

  let width = $state(0);
  let height = $state(0);
  let hidden = $state(document.hidden);
  let canvas = $state<HTMLCanvasElement>();
  let painter = $state.raw<Painter | null>(null);
  const contrast = new MediaQuery('(forced-colors: active)');
  const calm = $derived(prefersReducedMotion.current);
  const perPixel = $derived(Math.min(MOST_PER_PIXEL, devicePixelRatio.current ?? 1));

  // svelte-ignore state_referenced_locally
  const change = new Change<FigureName>(shown, performance.now());
  const figure = $derived.by(() => {
    // Whoever asks for less movement gets a new leg, which stands still, and dances with another one after that.
    if (Math.min(width, height) < SMALLEST) return null;
    const room = { width, height, handle: height - pad / 2 };
    return new Figure(room, designOf(shown), calm ? 1 : change.way);
  });
  let dancer = new Dancer();
  const hearing = new Hearing();
  const cue = new Cue();
  let lagS: number | null = null;

  $effect(() => {
    if (!canvas) return;
    const made = (painter = createPainter(canvas));
    drawn = made !== null;
    return () => made?.stop();
  });
  $effect(() => {
    if (!painter || !figure || !canvas) return;
    // They are other ones in a high contrast mode.
    void contrast.current;
    const { color, outlineColor } = getComputedStyle(canvas);
    const colours = { ink: numbersIn(color), page: numbersIn(outlineColor) };
    painter.show(figure.scene, colours, perPixel);
    painter.paint();
  });

  /** The canvas begins and ends on whole pixels of the screen, or the browser would blur it to make it fit. */
  const onScreen = (pixels: number) => `${Math.round(pixels * perPixel) / perPixel}px`;
  const box = $derived(figure?.scene.box);

  /** Of `rgb(0, 159, 212)`. */
  function numbersIn(colour: string): readonly [number, number, number] {
    const [red = 0, green = 0, blue = 0] = (colour.match(/[\d.]+/g) ?? []).map(Number);
    return [red, green, blue];
  }

  $effect(() => {
    // While the sound stands still, so do the beats, and the clocks would learn from that.
    if (audible) dancer.look(view, performance.now());
  });
  // On its own, as it must not run again for the same view.
  $effect(() => cue.look(view, performance.now()));
  $effect(() => {
    // Behind a hidden page nobody would see it come.
    const how = { audible, mayChange: chosen === 'auto' && !calm && !hidden };
    const next = figureAfter(change.shown);
    cue.direct(change, next, view, how, performance.now(), 1000 * (lagS ?? 0));
  });
  $effect(() => {
    if (!painter || !figure) return;
    const nowMs = performance.now();
    if (calm) {
      dancer = new Dancer();
      change.put(chosen === 'auto' ? change.shown : chosen, nowMs);
      shown = change.shown;
      return;
    }
    if (chosen !== 'auto') change.choose(chosen, nowMs);
    dancer.setAwake(audible, nowMs);
    if (hidden) return;
    return dance(figure, painter);
  });

  /** Asks for frames until the figure is there and has come to rest. */
  function dance(figure: Figure, painter: Painter): () => void {
    let frame = 0;
    let lastMs = performance.now();
    const draw = (nowMs: number) => {
      const passedS = Math.min(LONGEST_FRAME_S, Math.max(0, (nowMs - lastMs) / 1000));
      lastMs = nowMs;
      const heard = hear();
      lagS = lagS === null ? heard.lagS : lagS + (heard.lagS - lagS) * Math.min(1, passedS / LAG_S);
      hearing.listen(heard.live, heard.next, lagS, passedS);
      change.step(nowMs);
      figure.move(dancer.movementAt(nowMs, lagS * 1000), hearing, passedS, change.way);
      painter.paint();
      // Then the next one is made, and goes on from here.
      shown = change.shown;
      frame = isDancing() ? requestAnimationFrame(draw) : 0;
    };
    const isDancing = () => dancer.moving || !figure.atRest || change.runs;
    if (isDancing()) frame = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(frame);
  }
</script>

<svelte:document onvisibilitychange={() => (hidden = document.hidden)} />

<div aria-hidden="true" bind:clientWidth={width} bind:clientHeight={height}>
  <canvas
    bind:this={canvas}
    hidden={!painter || !figure}
    style:left={box && onScreen(box.x)}
    style:top={box && onScreen(box.y)}
    style:width={box && onScreen(box.width)}
    style:height={box && onScreen(box.height)}
  ></canvas>
</div>

<style>
  div {
    position: absolute;
    inset: 0;
    pointer-events: none;
  }
  /* The painter reads its two colours from here: the cables, and the page that shows around each of them. */
  canvas {
    position: absolute;
    color: var(--cable);
    outline-color: var(--rim);
    forced-color-adjust: none;
  }
</style>
