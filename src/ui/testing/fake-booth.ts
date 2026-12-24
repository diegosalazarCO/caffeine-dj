// Stands in for the two DJs in one app, so that the pads can be looked at without a Mac and without the real DJ. The
// Selector is the real session. The live Remixer is a small script over a made-up pack: it goes through every state that a
// pad can have, and answers taps in the way the real one does, roughly.
import type { HandRow, JamView, LayerView, PadState, PlaceView } from '../../app/jam-view.ts';
import type { Board, Runner } from '../../app/player.ts';
import type { Session } from '../../app/session.ts';
import { DOING, type DeckView, type SessionView } from '../../app/view.ts';
import {
  BAR_BEATS,
  PAD_LAYERS,
  ROOMS,
  SAMPLE_RATE,
  STYLE,
  STYLES,
  type Loop,
  type Pack,
  type PadLayer,
  type StyleId,
} from '../../core/jam/loops.ts';
import { asShare } from '../../core/lib/share.ts';
import type { Mixer } from '../../core/ports.ts';
import type { Wish } from '../../core/wish.ts';

/** From this beat on a layer plays this. `none`: there is nothing that fits. */
interface Cue {
  readonly at: number;
  readonly loop: Loop | null | 'none';
  readonly mine?: boolean;
}
interface Chapter {
  readonly number: number;
  readonly style: StyleId;
  readonly from: number;
  readonly turn: readonly [number, number];
}

const PHRASE = 32;
const CHAPTER = 5 * PHRASE;
/** Beats up to a change that a pad shows. */
const NEAR = 4 * BAR_BEATS;
const HINGE = 2 * BAR_BEATS;
const ROUTE: readonly StyleId[] = [
  ...(['rock', 'metalcore', 'cumbia', 'reggaeton', 'electronic', 'tropical', 'metal'] as const),
];
const BED: readonly PadLayer[] = ['bass', 'band'];

const bpmOf = (style: StyleId) => (60 * SAMPLE_RATE) / ROOMS[STYLE[style].room].beatFrames;
const inBars = (beats: number) => {
  const bars = Math.ceil(beats / BAR_BEATS);
  return `in ${bars} ${bars === 1 ? 'bar' : 'bars'}`;
};

export interface FakeBoothOptions {
  readonly pack: Pack;
  /** The Remixer was chosen the last time. */
  readonly on: boolean;
  /** Styles and layers whose files do not come until `deliver` says so. */
  readonly held: ReadonlySet<string>;
  /** Styles of which the pack has too little. */
  readonly missing: ReadonlySet<string>;
  /** Hears of every tap. */
  readonly tapped: (name: string, ...what: unknown[]) => void;
}

export class FakeBooth implements Runner, Board {
  private readonly session: Session;
  private readonly mixer: Mixer;
  private readonly options: FakeBoothOptions;
  private readonly listeners = new Set<(view: SessionView) => void>();
  private songs: SessionView;
  private on: boolean;
  private picked: StyleId | null = null;
  private phase: 'idle' | 'opening' | 'playing' = 'idle';
  private paused = false;
  private lastS = 0;
  private beat = 0;
  private chapters: Chapter[] = [];
  private cues: Record<PadLayer, Cue[]> = this.noCues();
  /** The beats on which everything comes back. */
  private drops: number[] = [];
  /** What was tapped and has not arrived. */
  private awaited: { readonly name: string; readonly go: () => void } | null = null;

  constructor(session: Session, mixer: Mixer, options: FakeBoothOptions) {
    this.session = session;
    this.mixer = mixer;
    this.options = options;
    this.on = options.on;
    this.songs = session.view();
    session.subscribe((view) => {
      this.songs = view;
      this.notify();
    });
  }

  get choices() {
    return this.session.choices;
  }

  subscribe = (listener: (view: SessionView) => void) => {
    this.listeners.add(listener);
    listener(this.view());
    return () => void this.listeners.delete(listener);
  };
  refresh = () => this.session.refresh();
  search = (text: string) => this.session.search(text);
  queueNext: Session['queueNext'] = (track) => this.session.queueNext(track);
  setPreset: Session['setPreset'] = (preset) => this.session.setPreset(preset);
  setLeaving: Session['setLeaving'] = (leaving) => this.session.setLeaving(leaving);
  holdBuild: Session['holdBuild'] = (held) =>
    this.on ? this.options.tapped('holdBuild', held) : this.session.holdBuild(held);
  movePad: Session['movePad'] = (x, y) => this.session.movePad(x, y);
  releasePad = () => this.session.releasePad();
  hear = () => this.session.hear();
  lose = () => this.session.lose();

  setWish({ remixer, ...change }: Partial<Wish>) {
    if (remixer && remixer.on !== this.on) this.handOver(remixer.on);
    this.session.setWish(change);
    this.notify();
  }

  /** While music plays, the other DJ goes on. */
  private handOver(on: boolean) {
    const plays = this.view().phase !== 'IDLE';
    this.on = on;
    this.phase = 'idle';
    if (!plays) return;
    if (on) this.start();
    else if (this.songs.phase === 'IDLE') this.session.start();
  }

  start() {
    if (!this.on) return this.session.start();
    void this.mixer.resume();
    this.phase = 'opening';
    this.lastS = this.mixer.nowS();
    this.notify();
  }

  async setPaused(paused: boolean) {
    this.paused = paused;
    if (!this.on) return this.session.setPaused(paused);
    this.notify();
    await (paused ? this.mixer.pause() : this.mixer.resume());
  }

  tick() {
    const nowS = this.mixer.nowS();
    const passedS = nowS - this.lastS;
    this.lastS = nowS;
    if (!this.on) return this.session.tick();
    if (this.phase === 'opening' && passedS > 0) this.open();
    else if (this.phase === 'playing' && !this.paused) {
      this.beat += (passedS * bpmOf(this.chapterAt(this.beat).style)) / 60;
      if (this.chapters.at(-1)!.from <= this.beat) this.plan();
    }
    this.notify();
  }

  mixNext() {
    if (this.on) this.goTo(this.chapters.at(-1)!.style);
    else this.session.mixNext();
  }

  goTo(style: StyleId) {
    this.options.tapped('goTo', style);
    if (this.phase === 'idle') this.picked = this.picked === style ? null : style;
    else if (this.phase === 'playing') this.whenThere(style, () => this.turnTo(style));
    this.notify();
  }

  toggle(layer: PadLayer) {
    this.options.tapped('toggle', layer);
    const sounds = ['in', 'coming'].includes(this.layerView(layer).state);
    if (sounds) this.cue(layer, null, Math.floor(this.beat) + 1);
    else this.whenThere(layer, () => this.cue(layer, this.handOf(layer)[0]!, this.nextBar()));
    this.notify();
  }

  put(sound: string) {
    this.options.tapped('put', sound);
    const loop = this.options.pack.loops.get(sound)!;
    for (const layer of BED.includes(loop.layer) ? BED : [loop.layer])
      this.cue(
        layer,
        this.handOf(layer).find(({ bed, id }) => id === sound || (bed && bed === loop.bed))!,
        this.nextBar(),
      );
    this.notify();
  }

  guest() {
    this.options.tapped('guest');
    this.visit(this.nextBar(), true);
    this.notify();
  }

  drop() {
    this.options.tapped('drop');
    this.dropFrom(this.nextBar());
    this.notify();
  }

  /** The file is there. */
  deliver(name: string) {
    if (this.awaited?.name !== name) return;
    this.awaited.go();
    this.awaited = null;
    this.notify();
  }

  view(): SessionView {
    const wish = { ...this.songs.wish, remixer: { on: this.on, chosen: [] } };
    if (!this.on) return { ...this.songs, wish };
    const live = this.phase === 'playing' ? this.liveChapter() : null;
    const next = live && this.chapters.find(({ number }) => number === live.number + 1)!;
    const turns = next !== null && this.beat >= next.turn[0];
    const until = next ? next.turn[0] - this.beat : Infinity;
    const phase = this.phase === 'idle' ? 'IDLE' : !next ? 'ANALYZING' : null;
    return {
      ...this.songs,
      wish,
      phase: phase ?? (turns ? 'TRANSITIONING' : until <= NEAR ? 'PHASE_LOCKING' : 'CRUISING'),
      paused: this.paused,
      live: live && this.deckOf(live, next!),
      next: next && this.deckOf(next, { turn: [next.from + CHAPTER, next.from + CHAPTER] }, turns),
      bpm: live && bpmOf(this.chapterAt(this.beat).style),
      locked: turns && STYLE[next.style].room === STYLE[live!.style].room,
      mix:
        next && turns
          ? {
              share: asShare((this.beat - next.turn[0]) / (next.turn[1] - next.turn[0])),
              lengthS: ((next.turn[1] - next.turn[0]) * 60) / bpmOf(live!.style),
            }
          : null,
      message: this.message(live, next, turns),
      canStart: this.phase === 'idle',
      canMixNext: this.phase === 'playing' && !turns,
      songs: 0,
      tracks: [],
      problems: new Map(),
      section: null,
      moods: new Map(),
      jam: this.jamView(live, next),
    };
  }

  private message(live: Chapter | null, next: Chapter | null, turns: boolean) {
    if (this.phase === 'idle') return null;
    if (!live || !next) return 'Loading…';
    if (turns) return STYLE[next.style].room === STYLE[live.style].room ? DOING.blend : DOING.echo;
    const drop = this.nextDrop();
    if (drop !== null) return `Drop ${inBars(drop - this.beat)}`;
    const until = next.turn[0] - this.beat;
    return until <= NEAR ? `${STYLE[next.style].name} ${inBars(until)}` : null;
  }

  private jamView(live: Chapter | null, next: Chapter | null): JamView {
    const layers = PAD_LAYERS.map((layer) => this.layerView(layer));
    const drop = this.nextDrop();
    return {
      layers,
      places: STYLES.map((style) => {
        const state = this.placeOf(style, live, next);
        const isAsked = this.phase !== 'playing' || this.isTapped || state === 'loading';
        return { style, state, mine: isAsked && (state === 'coming' || state === 'loading') };
      }),
      guest: this.guestOf(live, next),
      dropInBars: drop === null ? null : Math.ceil((drop - this.beat) / BAR_BEATS),
      hand: live ? PAD_LAYERS.map((layer) => this.rowOf(layer, live.style)) : [],
      report: { late: 0, longestWaitS: 1.04, bytes: 84_200_000 },
    };
  }

  private guestOf(live: Chapter | null, next: Chapter | null): JamView['guest'] {
    const { style, state, inBeats } = this.layerView('voice');
    if (!style || !live || style === live.style || style === next?.style) return null;
    if (state === 'coming') return { style, state, inBeats: inBeats! };
    const leaves = this.cues.voice.find(({ at }) => at > this.beat)?.at ?? this.beat + PHRASE;
    return { style, state: 'in', barsLeft: Math.ceil((leaves - this.beat) / BAR_BEATS) };
  }

  private nextDrop(): number | null {
    return this.drops.find((at) => at > this.beat && at - this.beat <= NEAR + BAR_BEATS) ?? null;
  }

  private placeOf(style: StyleId, live: Chapter | null, next: Chapter | null): PlaceView['state'] {
    if (this.options.missing.has(style)) return 'none';
    if (this.awaited?.name === style) return 'loading';
    if (this.phase !== 'playing') return style === this.picked ? 'coming' : 'away';
    if (style === live?.style) return 'here';
    if (style !== next?.style) return 'away';
    return this.beat >= next.turn[0] - NEAR || this.isTapped ? 'coming' : 'next';
  }
  private isTapped = false;

  private layerView(layer: PadLayer): LayerView {
    const now = this.cues[layer].findLast(({ at }) => at <= this.beat);
    const then = this.cues[layer].find(({ at }) => at > this.beat);
    const near = then && then.at - this.beat <= NEAR ? then : undefined;
    const [plays, comes] = [loopOf(now), loopOf(near)];
    const waits = this.awaited?.name === layer;
    let state: PadState = 'out';
    if (waits) state = 'loading';
    else if (plays) state = near && !comes ? 'leaving' : 'in';
    else if (comes) state = 'coming';
    else if (now?.loop === 'none') state = 'none';
    const shown = plays ?? comes;
    return {
      ...{ layer, state, style: shown?.style ?? null, song: shown?.song ?? null },
      inBeats: near ? Math.ceil(near.at - this.beat) : null,
      mine: waits || (near ?? now)?.mine === true,
    };
  }

  private rowOf(layer: PadLayer, style: StyleId): HandRow {
    const view = this.layerView(layer);
    const loops = this.handOf(layer, style);
    const now = loopOf(this.cues[layer].findLast(({ at }) => at <= this.beat));
    const then = loopOf(
      this.cues[layer].find(({ at }) => at > this.beat && at - this.beat <= NEAR),
    );
    return {
      layer,
      loops: loops.map((loop) => ({
        ...{ sound: loop.id, style: loop.style, song: loop.song },
        state: loop === now ? view.state : loop === then ? 'coming' : 'out',
      })),
    };
  }

  private deckOf(chapter: Chapter, next: Pick<Chapter, 'turn'>, plays = true): DeckView {
    const bpm = bpmOf(chapter.style);
    const beat = this.beat - chapter.from;
    const seconds = (beats: number) => (Math.max(0, beats) * 60) / bpm;
    const lengthS = seconds(next.turn[1] - chapter.from);
    const heard = PAD_LAYERS.map((layer) => this.layerView(layer));
    const names = new Set(
      heard.flatMap(({ song, state }) => (song && state === 'in' ? [song] : [])),
    );
    const first = this.handOf('band', chapter.style)[0]!.song;
    return {
      track: {
        id: `jam-${chapter.number}`,
        title: STYLE[chapter.style].name,
        artist: beat >= 0 ? [...names].slice(0, 3).join(', ') : first,
      },
      ready: true,
      positionS: Math.min(lengthS, seconds(beat)),
      beat: plays ? beat : null,
      bpm: plays ? bpm : null,
      beatsPerBar: 4,
      liftBars: [(4 * PHRASE) / BAR_BEATS],
      lengthS,
      mixWindow: null,
    };
  }

  private open() {
    this.phase = 'playing';
    this.beat = 0;
    const style = this.picked ?? ROUTE[0]!;
    this.chapters = [{ number: 0, style, from: 0, turn: [0, 0] }];
    this.cues = this.noCues();
    this.drops = [];
    const [drums, shakers, bass, band] = this.firstOf(style);
    for (const loop of [shakers, band]) this.set(loop!.layer, loop!, 0);
    for (const loop of [drums, bass]) this.set(loop!.layer, loop!, 4 * BAR_BEATS);
    this.arrange(style, 0);
    this.plan();
  }

  /** What comes after the last chapter, by the route. */
  private plan() {
    this.isTapped = false;
    const last = this.chapters.at(-1)!;
    const style = ROUTE[(ROUTE.indexOf(last.style) + 1) % ROUTE.length]!;
    this.write(style, last.from + CHAPTER, 4 * BAR_BEATS);
  }

  private turnTo(style: StyleId) {
    const live = this.chapterAt(this.beat);
    this.chapters = this.chapters.filter(({ number }) => number <= live.number);
    const line = this.nextBar();
    for (const layer of PAD_LAYERS)
      this.cues[layer] = this.cues[layer].filter(({ at }) => at < line);
    this.drops = this.drops.filter((at) => at < line);
    const sameRoom = STYLE[style].room === STYLE[live.style].room;
    this.write(style, sameRoom ? line : line + HINGE, 2 * BAR_BEATS);
    this.isTapped = true;
  }

  /** One style after another: layer by layer in the same tempo, and through two bars without a beat into the other. */
  private write(style: StyleId, from: number, bedAfter: number) {
    const last = this.chapters.at(-1)!;
    const sameRoom = STYLE[style].room === STYLE[last.style].room;
    const [drums, shakers, bass, band] = this.firstOf(style);
    if (sameRoom) {
      this.set('voice', null, from);
      this.set('riff', 'none', from);
    } else {
      for (const layer of ['drums', 'shakers', 'bass', 'riff', 'voice'] as const)
        this.set(layer, null, from - HINGE);
      this.set('band', null, from);
    }
    this.set('shakers', shakers!, from);
    this.set('drums', drums!, sameRoom ? from + bedAfter : from);
    for (const loop of [bass, band]) this.set(loop!.layer, loop!, from + bedAfter);
    this.arrange(style, from);
    const turn = sameRoom
      ? ([from, from + 2 * bedAfter] as const)
      : ([from - HINGE, from] as const);
    this.chapters.push({ number: last.number + 1, style, from, turn });
  }

  /** The same small story in each style: a riff, a voice, a guest, and a drop. */
  private arrange(style: StyleId, from: number) {
    this.set('riff', this.handOf('riff', style)[0]!, from + PHRASE);
    this.set('drums', this.handOf('drums', style)[1]!, from + 1.5 * PHRASE);
    this.set('riff', null, from + 2 * PHRASE);
    this.set('voice', this.handOf('voice', style)[0]!, from + 2 * PHRASE);
    this.set('voice', this.handOf('voice', style).at(-1)!, from + 3 * PHRASE);
    this.dropFrom(from + 3.75 * PHRASE, style);
  }

  private visit(at: number, mine: boolean) {
    this.set('riff', null, at);
    this.set('voice', this.handOf('voice').at(-1)!, at, mine);
    this.set('voice', null, at + PHRASE);
  }

  private dropFrom(line: number, style?: StyleId) {
    const back = line + 4 * BAR_BEATS;
    this.drops.push(back);
    for (const layer of ['drums', 'bass', 'voice', 'riff'] as const) this.set(layer, null, line);
    for (const layer of ['drums', 'bass'] as const)
      this.set(layer, this.handOf(layer, style)[layer === 'drums' ? 1 : 0]!, back);
  }

  /** The listener decides, and what was planned for this layer in the next bars is off. */
  private cue(layer: PadLayer, loop: Loop | null, at: number) {
    this.cues[layer] = this.cues[layer].filter(
      (cue) => cue.at <= this.beat || cue.at > at + PHRASE,
    );
    this.set(layer, loop, at, true);
  }

  private set(layer: PadLayer, loop: Cue['loop'], at: number, mine = false) {
    this.cues[layer] = [
      ...this.cues[layer].filter((cue) => cue.at !== at),
      { at, loop, mine },
    ].sort((a, b) => a.at - b.at);
  }

  private whenThere(name: string, go: () => void) {
    if (this.options.held.has(name)) this.awaited = { name, go };
    else go();
  }

  private readonly nextBar = () => (Math.floor(this.beat / BAR_BEATS) + 1) * BAR_BEATS;

  /** The one whose tempo and loops count. */
  private chapterAt(beat: number): Chapter {
    return this.chapters.findLast(({ from }) => from <= beat) ?? this.chapters[0]!;
  }
  /** The one on the left of the screen, which stays there up to the end of the turn. */
  private liveChapter(): Chapter {
    return this.chapters.findLast(({ turn }) => turn[1] <= this.beat) ?? this.chapters[0]!;
  }

  private handOf(layer: PadLayer, style = this.chapterAt(this.beat).style): Loop[] {
    const { room } = STYLE[style];
    const all = [...this.options.pack.loops.values()].filter((loop) => loop.layer === layer);
    const own = all.filter((loop) => loop.style === style).slice(0, 2);
    const others = STYLES.filter((other) => STYLE[other].room === room);
    const guest = others[(others.indexOf(style) + 1) % others.length];
    return layer === 'voice' ? [...own, all.find((loop) => loop.style === guest)!] : own;
  }

  private firstOf(style: StyleId) {
    return (['drums', 'shakers', 'bass', 'band'] as const).map(
      (layer) => this.handOf(layer, style)[0],
    );
  }

  private noCues(): Record<PadLayer, Cue[]> {
    return { drums: [], shakers: [], bass: [], band: [], riff: [], voice: [] };
  }

  private notify() {
    const view = this.view();
    for (const listener of this.listeners) listener(view);
  }
}

const loopOf = (cue: Cue | undefined): Loop | null =>
  cue === undefined || cue.loop === 'none' ? null : cue.loop;
