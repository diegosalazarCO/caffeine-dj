<script lang="ts">
  import { flushSync } from 'svelte';
  import { partWay, smoothStep } from '../../../core/lib/share.ts';
  import { asSheet, type Points, type Sheet } from '../../../core/sheet/sheet.ts';
  import { numbersIn } from '../../leg/painter.ts';
  import '../../page.css';
  import '../words.css';
  import { typeArrives } from '../words.ts';
  import type { Words } from '../Video.svelte';
  import { Body, HIPS, NECK, type Maps } from './body.ts';
  import { Posing } from './pose.ts';
  import { LAYERS, LOW_TO_HIGH, Song } from './song.ts';
  import { viewOf, type View, type ViewName } from './views.ts';
  import { Waves } from './waves.ts';

  const { view: name }: { view: ViewName } = $props();

  let main = $state<HTMLElement>();
  let lines = $state<HTMLElement>();
  let bodyCanvas = $state<HTMLCanvasElement>();
  let wavesCanvas = $state<HTMLCanvasElement>();
  let words = $state.raw<Words>({});
  let view = $state.raw<View | null>(null);
  /** Her head carries the opening and the strip with it. */
  let head = $state('');
  let said = $state(1);
  /** The beats on the strip: how far each is from now, in units, and whether a bar begins there. */
  let beats = $state.raw<readonly { readonly far: number; readonly isBar: boolean }[]>([]);
  let ports = $state.raw<readonly number[]>([]);

  interface Loaded {
    readonly sheet: Sheet;
    readonly song: Song;
    readonly body: Body;
    readonly waves: Waves;
    readonly posing: Posing;
  }
  let loaded: Loaded | null = null;

  /** The shot fills the window. */
  const scale = $derived(view ? innerWidth / view.shot.width : 1);
  const camera = $derived.by(() => {
    if (!view) return 'none';
    const { stage, shot } = view;
    const x = innerWidth / 2 - scale * (shot.x - stage.x);
    const y = innerHeight / 2 - scale * (shot.y - stage.y);
    return `translate(${x}px, ${y}px) scale(${scale})`;
  });

  /** The numbers of a colour that the style of the page names. */
  function colour(of: string) {
    main!.style.color = `var(--${of})`;
    const numbers = numbersIn(getComputedStyle(main!).color);
    main!.style.color = '';
    return numbers;
  }

  export async function load(
    value: unknown,
    said: Words = {},
    data?: { readonly maps: Maps; readonly waves: Float32Array; readonly room: Points },
  ): Promise<void> {
    if (!data) throw new Error('She needs the maps of her drawing and the waves of the song');
    const sheet = asSheet(value);
    const song = new Song(data.waves);
    words = said;
    const seen = viewOf(name, 60 / sheet.bpm);
    view = seen;
    flushSync();
    const px = scale * devicePixelRatio;
    const shades = {
      ...{ rest: colour('woman-rest'), hot: colour('woman-hot'), dark: colour('woman-dark') },
      layers: LAYERS.map((layer) => colour(layer)),
    };
    const { stage, score } = seen;
    loaded = {
      ...{ sheet, song },
      body: new Body(bodyCanvas!, data.maps, song, shades, stage, px, score.joinS),
      waves: new Waves(wavesCanvas!, song, shades, seen, px),
      posing: new Posing(sheet, song, data.room),
    };
    await typeArrives(lines);
    frame(0);
  }

  export function frame(timeS: number): void {
    if (!loaded || !view) throw new Error('Load a sheet first');
    const { sheet, song, body, waves, posing } = loaded;
    const { score, stage } = view;
    const pose = posing.at(timeS);
    body.paint(timeS, pose);
    waves.paint(timeS);

    const beatS = 60 / sheet.bpm;
    const first = Math.ceil((timeS - sheet.firstBeatS) / beatS);
    beats = Array.from({ length: Math.ceil(score.aheadS / beatS) + 1 }, (_, i) => ({
      far: (sheet.firstBeatS + (first + i) * beatS - timeS) * score.perS,
      isBar: (first + i) % sheet.beatsPerBar === 0,
    }));
    ports = LOW_TO_HIGH.map((layer) => song.level(layer, timeS - score.joinS));
    // As her bones turn in `body.ts`: her head about her neck, and all of her about her hips.
    const about = ({ x, y }: { x: number; y: number }, degrees: number) => {
      const at = `${x - stage.x}px, ${y - stage.y}px`;
      return `translate(${at}) rotate(${degrees}deg) translate(${stage.x - x}px, ${stage.y - y}px)`;
    };
    head = `${about(HIPS, pose.lean)} ${about(NECK, pose.nod)}`;

    const near = Math.max(
      1 - smoothStep(0, 7, timeS),
      smoothStep(sheet.lengthS - 14, sheet.lengthS - 1, timeS),
    );
    said = partWay(0.86, 1, near);
    flushSync();
  }

  /** A line across the strip at a beat. */
  const across = ({ score: { lip, over, future, width } }: View, far: number) => {
    const [x, y] = [lip.x + future.x * far, lip.y + future.y * far];
    return `M${x} ${y}L${x + over.x * width} ${y + over.y * width}`;
  };
  /** The two long sides of the strip. */
  const sides = $derived(
    view
      ? [0, view.score.width].map((far) => {
          const { lip, over, future } = view!.score;
          const [x, y] = [lip.x + over.x * far, lip.y + over.y * far];
          return `M${x} ${y}L${x + future.x * 2200} ${y + future.y * 2200}`;
        })
      : [],
  );
  const portsAt = $derived(
    view
      ? view.ports.map(({ across, deep }) => {
          const { lip, over, future } = view!.score;
          return {
            x: lip.x + over.x * across - future.x * deep,
            y: lip.y + over.y * across - future.y * deep,
          };
        })
      : [],
  );
  const box = $derived(
    view ? `${view.stage.x} ${view.stage.y} ${view.stage.width} ${view.stage.height}` : '0 0 1 1',
  );
  const shift = $derived(view ? `translate(${-view.stage.x} ${-view.stage.y})` : '');
</script>

<main bind:this={main} class={name}>
  <div
    class="stage"
    style:width="{view?.stage.width ?? 0}px"
    style:height="{view?.stage.height ?? 0}px"
    style:transform={camera}
  >
    <canvas bind:this={bodyCanvas}></canvas>
    <div class="head" style:transform={head}>
      {#if view}
        <svg viewBox={box}>
          <defs>
            <clipPath id="score">
              <path d={view.strip} transform={shift} />
              <path d={view.opening} transform={shift} />
            </clipPath>
            <clipPath id="in-strip"><path d={view.strip} /></clipPath>
            <clipPath id="in-opening"><path d={view.opening} /></clipPath>
            <filter id="shade" x="-10%" y="-10%" width="120%" height="120%">
              <feGaussianBlur stdDeviation="12" />
            </filter>
          </defs>
          <path d={view.strip} class="paper" />
          <g clip-path="url(#in-strip)">
            {#each beats as { far, isBar }, i (i)}
              <path d={across(view, far)} class={['beat', isBar && 'bar']} />
            {/each}
          </g>
          <path d={view.opening} class="opening" />
          <g clip-path="url(#in-opening)">
            <path d={view.opening} class="shadow" filter="url(#shade)" />
            <path d={view.edge} class="edge" />
          </g>
          {#each sides as side, i (i)}<path d={side} class="side" />{/each}
        </svg>
      {/if}
      <canvas bind:this={wavesCanvas} style:clip-path={view ? 'url(#score)' : 'none'}></canvas>
      {#if view}
        <svg viewBox={box}>
          {#each portsAt as { x, y }, i (i)}
            <circle cx={x} cy={y} r="6.5" class="port" style:stroke="var(--{LOW_TO_HIGH[i]})" />
            <circle
              cx={x}
              cy={y}
              r="4.2"
              style:fill="var(--{LOW_TO_HIGH[i]})"
              opacity={0.12 + 0.88 * (ports[i] ?? 0)}
            />
          {/each}
        </svg>
      {/if}
    </div>
  </div>
  <div class="words" bind:this={lines} style:opacity={said}>
    {#if words.title}<p class="title">{words.title}</p>{/if}
    {#if words.credit}<p>{words.credit}</p>{/if}
  </div>
</main>

<style>
  main {
    --voice: var(--cable);
    --pulse: var(--woman-pulse);
    --keys: var(--woman-keys);
    --hum: var(--woman-hum);
    --guitars: var(--woman-guitars);
    --high: var(--woman-high);
    --bass: var(--woman-bass);
    --kick: var(--woman-kick);
    --snare: var(--woman-snare);
    --cymbals: var(--woman-cymbals);
    position: fixed;
    inset: 0;
    overflow: hidden;
    background: var(--page);
  }
  .stage {
    position: absolute;
    top: 0;
    left: 0;
    transform-origin: 0 0;
  }
  .head,
  canvas,
  svg {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
  }
  .head {
    transform-origin: 0 0;
  }
  .paper {
    fill: var(--woman-strip);
  }
  .opening {
    fill: var(--woman-opening);
  }
  .shadow {
    fill: none;
    stroke: var(--page);
    stroke-width: 34;
    opacity: 0.85;
  }
  .edge {
    fill: var(--cable);
    opacity: 0.24;
  }
  .beat {
    fill: none;
    stroke: var(--rule);
    stroke-width: 0.8;
    opacity: 0.6;
  }
  .bar {
    stroke-width: 1.6;
    opacity: 1;
  }
  .side {
    stroke: var(--woman-rest);
    stroke-width: 2.2;
  }
  .port {
    fill: var(--page);
    stroke-width: 1.5;
  }
  /* Upright they stand beside the strip, over her face, and wide below it, behind her. */
  .words {
    top: 11%;
    left: 7vmin;
    font-size: 3.5vmin;
  }
  .title {
    margin-bottom: 0.02em;
    font-size: 7.6vmin;
    white-space: nowrap;
  }
  .wide .words {
    top: auto;
    bottom: 12vmin;
    left: 55%;
  }
  .wide .title {
    font-size: 10vmin;
  }
</style>
