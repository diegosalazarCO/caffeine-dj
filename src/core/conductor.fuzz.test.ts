import { expect, it } from 'vitest';
import {
  initialState,
  step,
  type Command,
  type ConductorState,
  type Happening,
} from './conductor.ts';
import type { SoundCommand } from './conductor/state.ts';
import type { DeckId } from './deck.ts';
import { bandPlaysAlone, FakeMixer } from './fake-mixer.ts';
import { playedTrack, SOUNDS, steadyTrack } from './fake-tracks.ts';
import { seededRandom } from './lib/random.ts';
import { indexOfValue } from './lib/series.ts';
import type { Mix, PlanStyle } from './plan.ts';
import type { BarLevels, Cues, TrackAnalysis } from './track.ts';

/** About 80 mixes each. Raise it to 1000 for a while after changing the conductor. */
const SETS = 100;
const SET_S = 3600;

const FOLLOWS: Record<ConductorState['phase'], ConductorState['phase'][]> = {
  IDLE: ['ANALYZING'],
  ANALYZING: ['CRUISING', 'IDLE'],
  CRUISING: ['PHASE_LOCKING', 'HOLD_LOOP'],
  PHASE_LOCKING: ['TRANSITIONING', 'DECK_SWAP'],
  TRANSITIONING: ['DECK_SWAP'],
  // A very short track passes through CRUISING within one step.
  DECK_SWAP: ['CRUISING', 'HOLD_LOOP'],
  HOLD_LOOP: ['PHASE_LOCKING', 'ANALYZING'],
};

const FADES: readonly PlanStyle[] = ['safeFade', 'echoFade', 'sinkFade'];
const PRESETS = ['auto', 'auto', 'blend', 'relay', 'echo', 'sweep', 'glitch'] as const;

interface Report {
  mixes: number;
  touches: number;
  bridges: number;
  overlaps: number;
  playedOverlaps: number;
  worstPairMs: number;
}

/** An hour of random tracks, late loads, broken files, late timers and button mashing. */
class RandomSet {
  readonly report: Report = {
    mixes: 0,
    touches: 0,
    bridges: 0,
    overlaps: 0,
    playedOverlaps: 0,
    worstPairMs: 0,
  };
  private readonly seed: number;
  private readonly random: () => number;
  private readonly mixer = new FakeMixer();
  private readonly tracks = new Map<DeckId, { analysis: TrackAnalysis; startedS: number }>();
  /** Moments at which an effect starts or stops, to be compared with what is heard then. */
  private effects: { atS: number; onDownbeat: boolean }[] = [];
  private lastMix: Mix | null = null;
  private lastStyles: readonly PlanStyle[] = [];
  private touchedUntilS = 0;
  private arrivals: { atS: number; deck: DeckId; analysis: TrackAnalysis | null }[] = [];
  private state: ConductorState;

  constructor(seed: number) {
    this.seed = seed;
    this.random = seededRandom(seed);
    this.state = initialState({ seed, maxSoloBars: seed % 3 ? Infinity : 32 });
  }

  run() {
    while (this.mixer.timeS < SET_S) {
      // One tick in 20 is as late as in a hidden tab.
      this.mixer.timeS += this.chance(0.05) ? this.between(0.9, 1.1) : 0.25;
      if (this.state.phase === 'IDLE') this.send({ type: 'start' });
      this.receive();
      this.checkEffects();
      this.send({ type: 'tick' });
      this.pressSomething();
      this.listen();
    }
    return this.report;
  }

  private send(event: Happening) {
    const before = this.state.phase;
    const [after, commands] = step(this.state, { ...event, now: this.mixer.timeS });
    if (after.phase !== before && !FOLLOWS[before].includes(after.phase))
      throw new Error(`${this.where()}: ${before} became ${after.phase}`);
    this.state = after;
    for (const command of commands) this.obey(command);
  }

  private obey(command: Command) {
    switch (command.type) {
      case 'loadNext': {
        const deck = (['A', 'B'] as const).find(
          (id) => !this.tracks.has(id) && !this.arrivals.some((arrival) => arrival.deck === id),
        );
        if (!deck) throw new Error(`${this.where()}: a third track was asked for`);
        const waitS = this.chance(0.1) ? this.between(20, 200) : this.between(0.2, 8);
        const analysis = this.chance(0.15) ? null : this.track();
        this.arrivals.push({ atS: this.mixer.timeS + waitS, deck, analysis });
        return;
      }
      case 'evictNext':
        if (this.arrivals.length) this.arrivals = [];
        else for (const [id, { startedS }] of this.tracks) if (!startedS) this.tracks.delete(id);
        return;
      case 'release':
      case 'stop':
        void this.mixer.fadeOut(command.deck);
        this.tracks.delete(command.deck);
        if (command.type === 'release') this.send({ type: 'deckReleased' });
        return;
      default:
        this.play(command);
    }
  }

  private play(command: SoundCommand) {
    if (command.type === 'mix') {
      this.check(command.mix);
      // A drop comes when the listener lets go, and silences the echo of the touch as well.
      if (command.mix.plan.style !== 'dropCut' && command.mix.startS < this.touchedUntilS - 1e-9)
        throw new Error(`${this.where()}: a mix begins during a touch`);
      const { style } = command.mix.plan;
      if (style === 'bridge' && this.lastStyles.includes(style))
        throw new Error(`${this.where()}: the band plays again too soon`);
      this.lastStyles = [style, ...this.lastStyles].slice(0, 2);
      this.lastMix = command.mix;
    }
    if (command.type === 'touch') this.checkTouch(command);
    // The mixer refuses anything that comes too late.
    this.mixer.run(command);
    if (command.type === 'startBuild')
      this.effects = [
        { atS: command.build.startS, onDownbeat: false },
        { atS: command.build.endS, onDownbeat: true },
      ];
    if (command.type === 'endBuild')
      this.effects = [
        ...this.effects.filter(({ onDownbeat }) => !onDownbeat),
        { atS: command.atS, onDownbeat: true },
      ];
    if (command.type === 'play') this.tracks.get(command.start.deck)!.startedS = this.mixer.timeS;
    if (command.type === 'mix')
      this.tracks.get(command.mix.incoming.deck)!.startedS = this.mixer.timeS;
  }

  private receive() {
    for (const arrival of this.arrivals.filter(({ atS }) => atS <= this.mixer.timeS)) {
      this.arrivals = this.arrivals.filter((other) => other !== arrival);
      const { deck, analysis } = arrival;
      if (analysis) this.tracks.set(deck, { analysis, startedS: 0 });
      this.send(analysis ? { type: 'loaded', deck, analysis } : { type: 'loadFailed' });
    }
  }

  private pressSomething() {
    const button = this.random();
    if (button < 0.01) this.send({ type: 'mixNext' });
    else if (button < 0.015) this.send({ type: 'queueChanged' });
    else if (button < 0.025) this.send({ type: 'buildDown' });
    else if (button < 0.05) this.send({ type: 'buildUp' });
    else if (button < 0.052)
      this.send({ type: 'setLeaving', leaving: this.chance(0.5) ? 'end' : 'cooldown' });
    else if (button < 0.055)
      this.send({
        type: 'setPreset',
        preset: PRESETS[Math.floor(this.random() * PRESETS.length)]!,
      });
  }

  /** Something with music in it is always playing. */
  private listen() {
    if (this.state.phase === 'IDLE' || this.state.phase === 'ANALYZING') return;
    // The first deck starts 0.2 s after its command.
    const [first] = this.state.live.segments;
    if (this.mixer.timeS < first.atS) return;
    const heard = this.mixer.heard();
    const music = heard.filter(
      ({ deck, sourceS }) => sourceS <= this.tracks.get(deck)!.analysis.musicEndS + 1e-6,
    );
    if (!music.length && !bandPlaysAlone(this.lastMix, this.mixer.timeS))
      throw new Error(`${this.where()}: silence in ${this.state.phase} ${JSON.stringify(heard)}`);
  }

  /** Build starts on a beat and ends on a downbeat of the track that leads. */
  private checkEffects() {
    const { timeS } = this.mixer;
    const due = this.effects.filter(({ atS }) => atS <= timeS);
    this.effects = this.effects.filter((effect) => !due.includes(effect));
    if (this.state.phase === 'IDLE' || this.state.phase === 'ANALYZING') return;
    for (const { atS, onDownbeat } of due) {
      const mix = this.lastMix;
      // A plain fade has no beat to keep, not even where it ends.
      if (mix && FADES.includes(mix.plan.style) && atS >= mix.startS && atS <= mix.endS) continue;
      if (mix?.plan.drums && atS > mix.startS && atS < mix.endS - 1e-6) {
        const beat = indexOfValue(mix.beatTimesS, atS) / (onDownbeat ? 4 : 1);
        if (Math.abs(beat - Math.round(beat)) > 1e-3)
          throw new Error(`${this.where()}: a build meets the band on ${beat}`);
        continue;
      }
      this.mixer.timeS = atS;
      const heard = this.mixer.heard();
      this.mixer.timeS = timeS;
      // The outgoing track leads until the mix is over.
      const leader = heard.find(({ deck }) => deck === mix?.outgoing) ?? heard[0];
      // The set ended with the build, and another one has started since.
      if (!leader) continue;
      const { analysis } = this.tracks.get(leader.deck)!;
      const beat = beatIn(analysis, leader.sourceS) / (onDownbeat ? analysis.grid.beatsPerBar : 1);
      if (Math.abs(beat - Math.round(beat)) > 0.03)
        throw new Error(
          `${this.where()}: a build ${onDownbeat ? 'ends on bar' : 'starts on beat'} ${beat}`,
        );
    }
  }

  /** It leads to a lift of the live song, while that is alone. */
  private checkTouch({ deck, beatTimesS }: Extract<SoundCommand, { type: 'touch' }>) {
    const { analysis } = this.tracks.get(deck)!;
    const endS = beatTimesS.at(-1)!;
    this.report.touches++;
    this.touchedUntilS = endS;
    const bar = this.beatHeardAt(deck, analysis, endS) / analysis.grid.beatsPerBar;
    if (!analysis.cues!.liftBars!.some((lift) => Math.abs(lift - bar) < 1e-3))
      throw new Error(`${this.where()}: a touch leads to bar ${bar}`);
    if (this.lastMix && beatTimesS[0]! < this.lastMix.endS)
      throw new Error(`${this.where()}: a touch begins during a mix`);
  }

  /** Judges a mix from the made-up tracks themselves. */
  private check(mix: Mix) {
    const { plan, incoming, startS, endS } = mix;
    const live = this.tracks.get(mix.outgoing)!.analysis;
    const next = this.tracks.get(incoming.deck)!.analysis;
    this.report.mixes++;
    const beat = this.beatHeardAt(mix.outgoing, live, startS);
    const bar = beat / live.grid.beatsPerBar;
    if (Math.abs(bar - Math.round(bar)) > 1e-4)
      throw new Error(`${this.where()}: T0 falls on bar ${bar}`);
    const beatsOver = plan.drums?.aloneBeats[0] ?? (plan.beatMatched && plan.beats);
    const { clearUntilBar = Infinity } = live.cues ?? {};
    if (beatsOver && bar + beatsOver / live.grid.beatsPerBar > clearUntilBar + 1e-4)
      throw new Error(`${this.where()}: ${plan.style} follows a beat that is a guess`);
    if (incoming.segments.some(({ rate }) => rate < 0.9 - 1e-9 || rate > 1.1 + 1e-9))
      throw new Error(`${this.where()}: stretched too far`);
    if (!plan.beatMatched) {
      if (plan.style === 'bridge') this.report.bridges++;
      const bandUntilS = plan.drums && mix.beatTimesS[plan.drums.aloneBeats[1]]!;
      const startsAt = FADES.includes(plan.style) ? startS + 1 : (bandUntilS ?? endS);
      if (Math.abs(incoming.segments[0]!.atS - startsAt) > 1e-9)
        throw new Error(`${this.where()}: ${plan.style} overlaps`);
      return;
    }
    if (live.grid.beatsPerBar !== next.grid.beatsPerBar)
      throw new Error(`${this.where()}: two metres overlap`);
    this.report.overlaps++;
    if (live.grid.beatsS || next.grid.beatsS) this.report.playedOverlaps++;
    this.report.worstPairMs = Math.max(this.report.worstPairMs, this.worstPairMs(mix, next));
  }

  /** Distance from each beat of the live track to the beat of the next one that belongs to it, once that plays. */
  private worstPairMs({ beatTimesS, incoming }: Mix, next: TrackAnalysis): number {
    const together = beatTimesS.filter((beatS) => beatS >= incoming.segments[0]!.atS - 1e-9);
    const nextBeats = together.map((beatS) => {
      const segment = incoming.segments.findLast(({ atS }) => atS <= beatS + 1e-9)!;
      return beatIn(next, segment.sourceS + (beatS - segment.atS) * segment.rate);
    });
    const first = Math.round(nextBeats[0]!);
    if (first % next.grid.beatsPerBar)
      throw new Error(`${this.where()}: comes in on beat ${first}`);
    const ratio = Math.round((2 * (nextBeats.at(-1)! - first)) / (together.length - 1)) / 2;
    if (![0.5, 1, 2].includes(ratio)) throw new Error(`${this.where()}: ratio ${ratio}`);
    const beatMs = 60_000 / next.grid.bpm;
    return Math.max(...nextBeats.map((beat, i) => Math.abs(beat - first - i * ratio) * beatMs));
  }

  private beatHeardAt(deck: DeckId, analysis: TrackAnalysis, timeS: number): number {
    const now = this.mixer.timeS;
    this.mixer.timeS = timeS;
    const heard = this.mixer.heard().find((other) => other.deck === deck)!;
    this.mixer.timeS = now;
    return beatIn(analysis, heard.sourceS);
  }

  private track(): TrackAnalysis {
    const bpm = this.chance(0.6) ? this.between(118, 134) : this.between(70, 178);
    const lengthS = this.chance(0.12) ? this.between(5, 60) : this.between(90, 420);
    const beatsPerBar = this.chance(0.1) ? 3 : 4;
    const bars = (lengthS * bpm) / 60 / beatsPerBar;
    const options = {
      bars,
      beatsPerBar,
      firstDownbeatS: this.between(0, 1.5),
      confidence: this.chance(0.1) ? 0.2 : 0.9,
      feel: this.chance(0.1) ? 'triplet' : 'straight',
      sound: this.chance(0.9) ? Object.values(SOUNDS)[Math.floor(3 * this.random())] : undefined,
      cues: this.chance(0.5) ? this.cues() : {},
      ...(this.chance(0.7) && { levels: this.levels(bars) }),
    } as const;
    if (this.chance(0.7)) return steadyTrack(bpm, options as Parameters<typeof steadyTrack>[1]);
    return playedTrack(bpm, this.random, {
      ...(options as Parameters<typeof steadyTrack>[1]),
      bars: Math.ceil(bars),
      looseS: 0.003,
    });
  }

  /** An early drop makes the song start late in a mix. */
  private cues(): Cues {
    return {
      ...{ dropBar: this.chance(0.5) ? 4 : 32, liftBars: [12, 32, 52, 80] },
      ...(this.chance(0.5) && { mixOutBar: 60, outroBar: 76 }),
      ...(this.chance(0.5) && { clearUntilBar: 78 }),
    };
  }

  /** Every line is of another loudness, so many mixes would sink where they usually begin. */
  private levels(bars: number): BarLevels {
    const lines = Array.from({ length: Math.ceil(bars / 4) }, () =>
      Math.round(this.between(-20, 0)),
    );
    const every = lines.flatMap((db) => [db, db, db, db]);
    return { low: every, mid: every, high: every };
  }

  private chance(share: number) {
    return this.random() < share;
  }

  private between(low: number, high: number) {
    return low + this.random() * (high - low);
  }

  private where() {
    return `seed ${this.seed} at ${this.mixer.timeS.toFixed(1)} s`;
  }
}

/** Beat number at a second of a made-up track, by looking through its beats one by one. */
function beatIn({ grid }: TrackAnalysis, sourceS: number): number {
  const { beatsS } = grid;
  if (!beatsS) return ((sourceS - grid.firstDownbeatS) * grid.bpm) / 60;
  const before = beatsS.findLastIndex((beatS) => beatS <= sourceS + 1e-9);
  const next = beatsS[before + 1];
  return before + (next ? (sourceS - beatsS[before]!) / (next - beatsS[before]!) : 0);
}

it(`survives ${SETS} random sets of an hour`, { timeout: 120_000 }, () => {
  const total: Report = {
    ...{ mixes: 0, touches: 0, bridges: 0 },
    ...{ overlaps: 0, playedOverlaps: 0, worstPairMs: 0 },
  };
  for (let seed = 1; seed <= SETS; seed++) {
    const one = new RandomSet(seed).run();
    const { mixes, touches, bridges, overlaps, playedOverlaps, worstPairMs } = one;
    total.mixes += mixes;
    total.touches += touches;
    total.bridges += bridges;
    total.overlaps += overlaps;
    total.playedOverlaps += playedOverlaps;
    total.worstPairMs = Math.max(total.worstPairMs, worstPairMs);
  }
  expect(total.mixes).toBeGreaterThan(50 * SETS);
  expect(total.touches).toBeGreaterThan(2 * SETS);
  expect(total.bridges).toBeGreaterThan(2 * SETS);
  expect(total.playedOverlaps).toBeGreaterThan(5 * SETS);
  expect(total.worstPairMs).toBeLessThan(5);
});
