// Plays an evening of the live Remixer through the real Booth, the real DJ and the real player, faster than real time.
import { Booth, HeldSource } from '../../../src/app/booth.ts';
import { Session } from '../../../src/app/session.ts';
import { STUDIO_OPTIONS } from '../../../src/app/studio.ts';
import { WebMixer } from '../../../src/audio/web-mixer.ts';
import { parsePack, type PadLayer, type Part, type StyleId } from '../../../src/core/jam/loops.ts';
import type { LoopPlayer, LoopSource, Night, PlayerReport } from '../../../src/core/jam/ports.ts';
import type { Clip, Gesture, Score, Stretch } from '../../../src/core/jam/score.ts';
import { seededRandom } from '../../../src/core/lib/random.ts';
import { nextTask, RATE, Watched } from './set.ts';

/** As often as a slow phone calls `tick`. */
const TICK_S = 0.25;

/** Something the listener does. */
export type JamTouch = { readonly atS: number } & (
  | { readonly type: 'guest' | 'drop' | 'next' | 'again' | 'buildDown' | 'buildUp' | 'padUp' }
  | { readonly type: 'lock'; readonly style: StyleId }
  | { readonly type: 'browse'; readonly step: 1 | -1 }
  | { readonly type: 'swap'; readonly part: Part }
  | { readonly type: 'layer'; readonly layer: PadLayer }
  | { readonly type: 'pad'; readonly x: number; readonly y: number }
);

export interface JamOptions {
  readonly durationS: number;
  readonly seed: number;
  /** The latest first. */
  readonly nights?: readonly Night[];
  readonly touches?: readonly JamTouch[];
}

/** What was heard, put together from all scores. */
export interface JamReport {
  readonly tempo: readonly Stretch[];
  readonly clips: readonly Clip[];
  readonly gestures: readonly Gesture[];
  /** When the screen named another style as the one that plays. */
  readonly styles: readonly { readonly atS: number; readonly style: StyleId }[];
  readonly player: PlayerReport;
  readonly mostBytes: number;
  readonly night: Night | null;
  readonly messages: readonly string[];
  readonly renderS: number;
}

/** Hands everything on to the player, and remembers what each score left of the ones before it. */
class WatchedPlayer implements LoopPlayer {
  tempo: readonly Stretch[] = [];
  clips: readonly Clip[] = [];
  gestures: readonly Gesture[] = [];
  mostBytes = 0;
  private readonly player: LoopPlayer;
  private readonly watch: Watched['watch'];

  constructor(player: LoopPlayer, watch: Watched['watch']) {
    this.player = player;
    this.watch = watch;
  }

  get report() {
    return this.player.report;
  }
  nowFrame = () => this.player.nowFrame();
  drop = (id: string) => this.player.drop(id);
  leave = (atFrame: number) => this.player.leave(atFrame);

  async load(...order: Parameters<LoopPlayer['load']>) {
    await this.watch(this.player.load(...order));
    this.mostBytes = Math.max(this.mostBytes, this.report.bytes);
  }

  play(score: Score) {
    const { from } = score;
    const nameOf = ({ layer, sound, from, anchor }: Clip) => `${layer} ${sound} ${from} ${anchor}`;
    const renewed = new Set(score.clips.map(nameOf));
    const over = this.clips
      .filter((clip) => clip.from < from && !renewed.has(nameOf(clip)))
      .map((clip) => ({ ...clip, to: Math.min(clip.to ?? from, from) }));
    this.clips = [...over, ...score.clips];
    const [first] = score.tempo;
    this.tempo = [...this.tempo.filter(({ beat }) => beat < first!.beat), ...score.tempo];
    this.gestures = [...this.gestures.filter(({ at }) => at < from), ...score.gestures].filter(
      (gesture, i, all) => all.findIndex(({ at }) => at === gesture.at) === i,
    );
    this.player.play(score);
  }
}

function obey(booth: Booth, touch: JamTouch): void {
  switch (touch.type) {
    case 'guest':
      return booth.guest();
    case 'drop':
      return booth.drop();
    case 'next':
      return booth.mixNext();
    case 'buildDown':
    case 'buildUp':
      return booth.holdBuild(touch.type === 'buildDown');
    case 'lock':
      return booth.lock(touch.style);
    case 'browse':
      return booth.browse(touch.step);
    case 'again':
      return booth.again();
    case 'swap':
      return booth.swap(touch.part);
    case 'layer':
      return booth.toggle(touch.layer);
    case 'pad':
      return booth.movePad(touch.x, touch.y);
    case 'padUp':
      return booth.releasePad();
  }
}

async function fetched(file: string): Promise<Response> {
  const response = await fetch(file);
  if (!response.ok) throw new Error(`${file} answered ${response.status}`);
  return response;
}

/** The pack lies beside the page: `pack.json` and its sounds. */
const PACK: LoopSource = {
  pack: async () => parsePack(await (await fetched('pack.json')).json()),
  read: async (id) => (await fetched(`${id}.webm`)).arrayBuffer(),
};

export async function renderJam(
  options: JamOptions,
): Promise<{ channels: Float32Array<ArrayBuffer>[]; report: JamReport }> {
  const { durationS, seed, nights = [], touches = [] } = options;
  const startedAt = performance.now();
  const ctx = new OfflineAudioContext(2, Math.round(durationS * RATE), RATE);
  const webMixer = new WebMixer(ctx, { start: async () => {}, pause: async () => {} });
  const mixer = new Watched(webMixer);
  const watch = mixer.watch.bind(mixer);
  const player = new WatchedPlayer(webMixer.loops, watch);
  let night: Night | null = null;
  const held = new HeldSource({ crates: async () => [], read: () => Promise.reject(new Error()) });
  const booth = new Booth({
    ...{ mixer, player, held, session: new Session({ mixer, source: held }, STUDIO_OPTIONS) },
    loops: { pack: () => watch(PACK.pack()), read: (id) => watch(PACK.read(id)) },
    nights: { past: () => nights, keep: (latest) => (night = latest) },
    ...{ random: seededRandom(seed), remixes: true },
  });
  await booth.refresh();
  await mixer.resume();
  await mixer.settled();

  const styles: JamReport['styles'][number][] = [];
  const messages: string[] = [];
  const look = (atS: number) => {
    const { jam, message } = booth.view();
    const here = jam?.places.find(({ state }) => state === 'here')?.style;
    if (here && here !== styles.at(-1)?.style) styles.push({ atS, style: here });
    if (message && message !== messages.at(-1)) messages.push(message);
  };
  const due = touches.toSorted((a, b) => a.atS - b.atS);
  const moments = Array.from({ length: Math.ceil(durationS / TICK_S) }, (_, i) => i * TICK_S);
  const happen = async (atS: number) => {
    if (atS === 0) await nextTask();
    if (atS === TICK_S) booth.start();
    while (due[0] && due[0].atS <= atS + 1e-6) obey(booth, due.shift()!);
    booth.tick();
    look(atS);
    await mixer.settled();
    await ctx.resume();
  };
  const all = [...new Set([...moments, ...due.map((touch) => touch.atS)])].map((atS) =>
    ctx.suspend(atS).then(() => happen(atS)),
  );
  // After an error nobody would let the render go on.
  const [buffer] = await Promise.all([ctx.startRendering(), ...all]);
  const { tempo, clips, gestures, mostBytes, report } = player;
  return {
    channels: [buffer.getChannelData(0), buffer.getChannelData(1)],
    report: {
      ...{ tempo, clips, gestures, styles, player: report, mostBytes, night, messages },
      renderS: (performance.now() - startedAt) / 1000,
    },
  };
}
