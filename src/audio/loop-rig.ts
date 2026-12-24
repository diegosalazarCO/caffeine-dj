import { bytesOf, ROOMS, SAMPLE_RATE, type Sound, type SoundId } from '../core/jam/loops.ts';
import type { LoopPlayer, PlayerReport } from '../core/jam/ports.ts';
import { frameOf, type Score } from '../core/jam/score.ts';
import { closeSeam } from '../core/dsp/seam.ts';
import { decode } from './decode.ts';
import { DeckStrip } from './deck-strip.ts';
import type { Engine } from './engine.ts';
import { Evening, type Held } from './evening.ts';

/** Over so long the end of a loop becomes its beginning. */
const SEAM_FRAMES = 480;

/** An evening that is over but still rings, and what it held. */
interface Farewell {
  readonly evening: Evening;
  readonly held: ReadonlyMap<SoundId, Held>;
}

/** Plays loops in layers. All of them go through one strip into the place of our own band, and so through the rack. */
export class LoopRig implements LoopPlayer {
  private readonly ctx: BaseAudioContext;
  private readonly build: () => Promise<Engine>;
  private engine: Engine | null = null;
  private held = new Map<SoundId, Held>();
  private evening: Evening | null = null;
  private readonly farewells = new Set<Farewell>();
  private left: Promise<void> = Promise.resolve();
  /** Not connected, so that they cost a phone nothing while the other DJ plays. */
  private readonly restingStrips: DeckStrip[] = [];
  private late = 0;
  private longestWaitFrames = 0;
  private lastScoreFrame: number | null = null;

  constructor(ctx: BaseAudioContext, engine: () => Promise<Engine>) {
    this.ctx = ctx;
    this.build = engine;
  }

  nowFrame(): number {
    return Math.round(this.ctx.currentTime * SAMPLE_RATE);
  }

  get report(): PlayerReport {
    const all = [this.held, ...[...this.farewells].map(({ held }) => held)];
    const bytes = all
      .flatMap((held) => [...held.values()])
      .reduce((sum, one) => sum + bytesHeld(one), 0);
    return { late: this.late, longestWaitS: this.longestWaitFrames / SAMPLE_RATE, bytes };
  }

  load(sound: Sound, file: ArrayBuffer): Promise<void> {
    const known = this.held.get(sound.id);
    if (known) return known.loaded;
    const mine: Held = { sound, buffer: null, loaded: Promise.resolve() };
    this.held.set(sound.id, mine);
    mine.loaded = this.fill(mine, file, this.held);
    return mine.loaded;
  }

  drop(id: SoundId): void {
    this.held.delete(id);
    this.evening?.drop(id, this.nowFrame());
  }

  play(score: Score): void {
    const nowFrame = this.nowFrame();
    this.evening ??= this.begin(frameOf(score.tempo, score.from), nowFrame);
    this.late += this.evening?.play(score, this.held, nowFrame) ?? score.clips.length;
    this.longestWaitFrames = Math.max(
      this.longestWaitFrames,
      nowFrame - (this.lastScoreFrame ?? nowFrame),
    );
    this.lastScoreFrame = nowFrame;
  }

  leave(atFrame: number): Promise<void> {
    const { evening, held } = this;
    this.held = new Map();
    this.evening = null;
    if (evening) this.left = this.sayGoodbye({ evening, held }, atFrame);
    return this.left;
  }

  private async fill(mine: Held, file: ArrayBuffer, held: Map<SoundId, Held>): Promise<void> {
    const { ctx } = this;
    try {
      this.engine = await this.build();
      // Making one takes a moment, and `play` must not wait.
      if (!this.evening && !this.restingStrips.length) this.restingStrips.push(new DeckStrip(ctx));
      const buffer = await decode(ctx, file);
      closeLoop(buffer, mine.sound);
      mine.buffer = buffer;
    } catch (error) {
      // It may have been dropped, and asked for again.
      if (held.get(mine.sound.id) === mine) held.delete(mine.sound.id);
      throw error;
    }
  }

  /** Null as long as nothing was ever loaded. */
  private begin(lineFrame: number, nowFrame: number): Evening | null {
    const strip = this.restingStrips.pop();
    if (!this.engine || !strip) return null;
    const { drummer, rack } = this.engine;
    for (const { evening } of this.farewells) evening.giveWay(lineFrame, nowFrame);
    [this.late, this.longestWaitFrames, this.lastScoreFrame] = [0, 0, null];
    strip.output.connect(drummer.output);
    return new Evening(this.ctx, strip, rack.pad);
  }

  private async sayGoodbye(farewell: Farewell, atFrame: number): Promise<void> {
    const { evening } = farewell;
    this.farewells.add(farewell);
    await evening.leave(atFrame, this.nowFrame());
    this.farewells.delete(farewell);
    evening.strip.output.disconnect();
    this.restingStrips.push(evening.strip);
  }
}

const bytesHeld = ({ sound, buffer }: Held): number =>
  buffer ? buffer.length * buffer.numberOfChannels * 4 : bytesOf(sound);

/** Decoders may cut a little off either end, and the margins of the file are there for that. */
function closeLoop(buffer: AudioBuffer, { lead, beats, room, once }: Sound): void {
  const endFrame = lead + beats * ROOMS[room].beatFrames;
  if (buffer.length < endFrame) throw new Error('This loop is too short');
  if (once) return;
  for (let side = 0; side < buffer.numberOfChannels; side++)
    closeSeam(buffer.getChannelData(side), lead, endFrame, SEAM_FRAMES);
}
