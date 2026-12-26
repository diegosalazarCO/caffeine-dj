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
  import { designOf, type FigureName } from '../leg/figures.ts';
  import { coloursOf, createPainter, type Painter } from '../leg/painter.ts';
  import type { Scene } from '../leg/scene.ts';
  import '../page.css';
  import { showingNotes } from './beads.ts';
  import { Playing } from './playing.ts';
  import { roomOf } from './layout.ts';

  interface Props {
    figure: FigureName;
  }
  const { figure }: Props = $props();

  let room = $state<HTMLElement>();
  let canvas = $state<HTMLCanvasElement>();
  let said = $state<HTMLElement>();
  let words = $state.raw<Words>({});
  let box = $state.raw<Scene['box'] | null>(null);
  let painter: Painter | null = null;
  let playing: Playing | null = null;
  /** The scene that the painter has. */
  let shown: Scene | null = null;

  /**
   * Takes a sheet as a script read it from a file, and puts the figure there for the size of the window. It is done
   * when the type has arrived and the figure is painted, and fails with a reason.
   */
  export async function load(value: unknown, wanted: Words = {}): Promise<void> {
    const sheet = asSheet(value);
    words = wanted;
    flushSync();
    await typeArrives();
    painter ??= createPainter(canvas!, { patient: true });
    if (!painter) throw new Error('This browser has no WebGL2, so nothing can paint the figure.');
    const size = { width: room!.clientWidth, height: room!.clientHeight };
    playing = new Playing(sheet, roomOf(size), showingNotes(designOf(figure)));
    show(playing.scene);
    if (!painter.paint()) throw new Error('The shaders of the figure do not work in this browser.');
  }

  /** Moves the figure to a time of the song and paints it, before this returns. */
  export function frame(timeS: number): void {
    if (!playing || !painter) throw new Error('There is no song yet. Wait for video.load(sheet).');
    playing.moveTo(timeS);
    if (playing.scene !== shown) show(playing.scene);
    if (!painter.paint())
      throw new Error('The browser took the graphics away, so nothing is painted.');
  }

  function show(scene: Scene): void {
    box = scene.box;
    // The canvas has its place before the painter gives it its size.
    flushSync();
    painter!.show(scene, coloursOf(canvas!), devicePixelRatio);
    shown = scene;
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

  /** The canvas begins and ends on whole pixels of the screen, or the browser would blur it to make it fit. */
  const onScreen = (pixels: number) =>
    `${Math.round(pixels * devicePixelRatio) / devicePixelRatio}px`;
</script>

<main>
  <div class="room" bind:this={room}>
    <canvas
      bind:this={canvas}
      hidden={!box}
      style:left={box && onScreen(box.x)}
      style:top={box && onScreen(box.y)}
      style:width={box && onScreen(box.width)}
      style:height={box && onScreen(box.height)}
    ></canvas>
  </div>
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
  /* The figure is as large as its room. A little air around it, or the tips of its plugs would touch the edge of the film. */
  .room {
    position: absolute;
    inset: 3vmin;
  }
  /* The painter reads its two colours from here, as in Leg.svelte: the ink, and the page that shows around each cable. */
  canvas {
    position: absolute;
    color: var(--blue);
    outline-color: var(--rim);
    forced-color-adjust: none;
  }
  /*
   * In the corner below and to the right, which every figure leaves free, upright and on its side: the leg has its toes
   * on the left, and the hand and the crossed legs end above it. A film is seen on a phone held upright as well as on a
   * wide screen, so everything counts from the shorter side.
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
