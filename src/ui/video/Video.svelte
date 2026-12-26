<script lang="ts" module>
  /** What stands in a corner of the picture. A sketch that is published has to name its song and its artist. */
  export interface Words {
    readonly title?: string;
    readonly credit?: string;
  }
</script>

<script lang="ts">
  import { flushSync } from 'svelte';
  import { asSheet } from '../../core/sheet/sheet.ts';
  import { Strands } from '../../core/sheet/strands.ts';
  import type { Figure } from '../leg/figure.ts';
  import { designOf, type FigureName } from '../leg/figures.ts';
  import { coloursOf, createPainter, type Colours, type Painter } from '../leg/painter.ts';
  import type { Scene } from '../leg/scene.ts';
  import '../page.css';
  import { showingNotes } from './beads.ts';
  import { Drawing, newTops } from './drawing.ts';
  import { INK_NAMES, strandInks } from './inks.ts';
  import { roomOf } from './layout.ts';
  import { planOf, type Layout, type Plan } from './plans.ts';
  import { Playing } from './playing.ts';
  import { linesOf } from './score.ts';
  import { BodyTops, dress } from './tops.ts';

  interface Props {
    figure: FigureName;
    layout: Layout;
  }
  const { figure, layout }: Props = $props();

  let picture = $state<HTMLElement>();
  let bodyCanvas = $state<HTMLCanvasElement>();
  let scoreCanvas = $state<HTMLCanvasElement>();
  let said = $state<HTMLElement>();
  let words = $state.raw<Words>({});
  let plan = $state.raw<Plan | null>(null);
  let box = $state.raw<Scene['box'] | null>(null);
  let bodyPainter: Painter | null = null;
  let scorePainter: Painter | null = null;
  let playing: Playing | null = null;
  let drawing: Drawing | null = null;
  /** The figure that the painter has, where its cables begin, and the ink of each of its strands. */
  let shown: Figure | null = null;
  let bodyTops: BodyTops | null = null;
  let inks: readonly number[] = [];
  const tops = newTops();

  /**
   * Takes a sheet as a script read it from a file, and lays the picture out for the size of the window. It is done
   * when the type has arrived and the first picture is painted, and fails with a reason.
   */
  export async function load(value: unknown, wanted: Words = {}): Promise<void> {
    const sheet = asSheet(value);
    words = wanted;
    const size = { width: picture!.clientWidth, height: picture!.clientHeight };
    const laid = planOf(layout, size, (60 * sheet.beatsPerBar) / sheet.bpm);
    plan = laid;
    flushSync();
    await typeArrives();
    const strands = new Strands(sheet);
    [playing, drawing, shown, bodyTops] = [null, null, null, null];
    if (laid.figure) {
      bodyPainter ??= painterOn(bodyCanvas!);
      playing = new Playing(
        sheet,
        roomOf(laid.figure),
        showingNotes(designOf(figure), !!laid.score),
      );
    }
    if (laid.score) {
      scorePainter ??= painterOn(scoreCanvas!);
      drawing = new Drawing(strands, laid.score, size);
      scorePainter.show(drawing.scene, allColoursOf(scoreCanvas!), devicePixelRatio);
      // Beside a score the body wears the colours of what plays on each of its cables.
      inks = strandInks(linesOf(strands));
    }
    paint(0);
  }

  /** Moves the picture to a time of the song and paints it, before this returns. */
  export function frame(timeS: number): void {
    if (!plan) throw new Error('There is no song yet. Wait for video.load(sheet).');
    playing?.moveTo(timeS);
    paint(timeS);
  }

  function paint(timeS: number): void {
    if (playing && playing.body !== shown) show(playing.body);
    if (drawing) {
      bodyTops?.read(tops, { x: plan!.figure!.x + box!.x, y: plan!.figure!.y + box!.y });
      drawing.write(timeS, bodyTops && tops);
    }
    for (const painter of [playing && bodyPainter, drawing && scorePainter])
      if (painter && !painter.paint())
        throw new Error('The browser took the graphics away, or its shaders do not work here.');
  }

  /** A figure that is new: after `load`, and after a time before the last one. */
  function show(body: Figure): void {
    box = body.scene.box;
    // The canvas has its place before the painter gives it its size.
    flushSync();
    if (drawing) {
      dress(body, inks);
      bodyTops = new BodyTops(body);
    }
    bodyPainter!.show(body.scene, allColoursOf(bodyCanvas!), devicePixelRatio);
    shown = body;
  }

  function painterOn(canvas: HTMLCanvasElement): Painter {
    const painter = createPainter(canvas, { patient: true });
    if (!painter) throw new Error('This browser has no WebGL2, so nothing can paint the picture.');
    return painter;
  }

  /** The colours of the page as the styles give them: the two of the figure, and one more for each ink of a film. */
  function allColoursOf(canvas: HTMLCanvasElement): Colours {
    const colours = coloursOf(canvas);
    const probe = document.createElement('i');
    canvas.after(probe);
    const more = INK_NAMES.map((name) => {
      probe.style.color = `var(${name})`;
      const [red = 0, green = 0, blue = 0] = getComputedStyle(probe).color.match(/[\d.]+/g) ?? [];
      return [Number(red), Number(green), Number(blue)] as const;
    });
    probe.remove();
    return { ...colours, inks: more };
  }

  /** The page shows other letters until its own have come, and no two films would begin alike. */
  async function typeArrives(): Promise<void> {
    const lines = [...(said?.children ?? [])];
    await Promise.all(
      lines.map((line) => {
        // Not `font`: that is empty where the page asks for figures of equal width.
        const { fontStyle, fontWeight, fontSize, fontFamily } = getComputedStyle(line);
        return document.fonts.load(
          `${fontStyle} ${fontWeight} ${fontSize} ${fontFamily}`,
          line.textContent,
        );
      }),
    );
  }

  /** A canvas begins and ends on whole pixels of the screen, or the browser would blur it to make it fit. */
  const onScreen = (pixels: number) =>
    `${Math.round(pixels * devicePixelRatio) / devicePixelRatio}px`;
</script>

<main bind:this={picture} class={{ glows: !!plan?.score }}>
  <canvas
    bind:this={bodyCanvas}
    hidden={!plan?.figure || !box}
    style:left={plan?.figure && box && onScreen(plan.figure.x + box.x)}
    style:top={plan?.figure && box && onScreen(plan.figure.y + box.y)}
    style:width={box && onScreen(box.width)}
    style:height={box && onScreen(box.height)}
  ></canvas>
  <canvas class="score" bind:this={scoreCanvas} hidden={!plan?.score} style:mask-image={plan?.fade}
  ></canvas>
  <svg class="filters" aria-hidden="true">
    <filter id="glow" x="-2%" y="-2%" width="104%" height="104%" color-interpolation-filters="sRGB">
      <feGaussianBlur stdDeviation="5" result="soft" />
      <feColorMatrix
        in="soft"
        type="matrix"
        values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 0.5 0"
      />
      <feMerge><feMergeNode /><feMergeNode in="SourceGraphic" /></feMerge>
    </filter>
  </svg>
  <div class="words clear" bind:this={said}>
    {#if words.title}<p class="title">{words.title}</p>{/if}
    {#if words.credit}<p>{words.credit}</p>{/if}
  </div>
</main>

<style>
  main {
    position: fixed;
    inset: 0;
    overflow: hidden;
    background: var(--page);
  }
  /* The painter reads its two colours from here, as in Leg.svelte: the ink, and the page that shows around each cable. */
  canvas {
    position: absolute;
    color: var(--cable);
    outline-color: var(--rim);
    forced-color-adjust: none;
  }
  /* The score lies over the whole picture, and over the body, into whose cables its lines go. */
  .score {
    inset: 0;
    width: 100%;
    height: 100%;
  }
  .filters {
    position: absolute;
    width: 0;
    height: 0;
  }
  .glows canvas {
    filter: url(#glow);
  }
  /*
   * In the corner below and to the right, which every figure leaves free, upright and on its side: the leg has its toes
   * on the left, and the hand and the crossed legs end above it. A score keeps a strip free there. A film is seen on a
   * phone held upright as well as on a wide screen, so everything counts from the shorter side.
   */
  .words {
    position: absolute;
    right: 0;
    bottom: 0;
    max-width: 42%;
    margin: 4.5vmin;
    color: var(--quiet);
    font-size: 2.4vmin;
    text-align: right;
  }
  .title {
    color: var(--ink);
    font-size: 3.4vmin;
    font-weight: 700;
  }
</style>
