// Stands in for the two DJs in one app, so that the pads can be looked at without a Mac and without the real DJ. The
// Selector is the real session. The live Remixer is a small script over made-up songs: it goes through every state that a
// pad and the card can have, and answers taps in the way the real one does, roughly.
import type {
  AgainView,
  HandRow,
  JamView,
  LayerView,
  NextView,
  PadState,
} from '../../app/jam-view.ts';
import type { Board, Runner } from '../../app/player.ts';
import type { Session } from '../../app/session.ts';
import { DOING, type DeckView, type SessionView } from '../../app/view.ts';
import { MOST_ROUNDS, ROUND_BEATS } from '../../core/jam/jam.ts';
import { USUAL_ROOM } from '../../core/jam/fake-pack.ts';
import {
  BAR_BEATS,
  bpmOf,
  LAYERS_OF,
  LOOP_BEATS as PHRASE,
  PAD_LAYERS,
  PARTS,
  STYLE,
  STYLES,
  type PadLayer,
  type Part,
  type StyleId,
} from '../../core/jam/loops.ts';
import { asShare } from '../../core/lib/share.ts';
import type { Mixer } from '../../core/ports.ts';
import type { Wish } from '../../core/wish.ts';

/** One song of a genre, counted from 0. */
interface Song {
  readonly style: StyleId;
  readonly number: number;
}
/** A genre and the song that each part is from. */
interface Variation {
  readonly style: StyleId;
  readonly songs: Readonly<Record<Part, Song | null>>;
}
interface Chapter extends Variation {
  readonly number: number;
  readonly from: number;
  readonly turn: readonly [number, number];
}
/** What comes, with all that was shown in its place. */
interface Next extends Chapter {
  readonly seen: readonly Variation[];
  readonly at: number;
  readonly mine: boolean;
}
/** From this beat on a layer plays this. `none`: there is nothing that fits. */
interface Cue {
  readonly at: number;
  readonly song: Song | null | 'none';
  readonly mine?: boolean;
}

const LENGTH = 5 * PHRASE;
/** Variations of one genre before the DJ leaves it. */
const STAYS = 2;
/** Beats up to a change that a pad shows. */
const NEAR = 4 * BAR_BEATS;
const HINGE = 2 * BAR_BEATS;
const SONGS_OF_A_STYLE = 6;
const DRUMS: readonly PadLayer[] = ['kick', 'snare', 'hats', 'perc'];
const BED: readonly PadLayer[] = ['bass', 'band'];

const FIRST_WORDS =
  'Paper Velvet Painted Distant Hollow Crooked Sleeping Borrowed Folded Wooden Seventh Marble'.split(
    ' ',
  );
const LAST_WORDS =
  'Lantern Orchard Compass Harbour Staircase Umbrella Satellite Teapot Meadow Tramway Postcard Lighthouse'.split(
    ' ',
  );

const partOf = (layer: PadLayer): Part => PARTS.find((part) => LAYERS_OF[part].includes(layer))!;
const idOf = (layer: PadLayer, { style, number }: Song) => `${style}-${layer}-${number}`;
const tempoOf = (style: StyleId) => bpmOf(USUAL_ROOM[style]);
const sharesRoom = (one: StyleId, other: StyleId) => USUAL_ROOM[one] === USUAL_ROOM[other];
const isSameSong = (one: Song | null, other: Song | null) =>
  one?.style === other?.style && one?.number === other?.number;

export interface FakeBoothOptions {
  /** The Remixer was chosen the last time. */
  readonly on: boolean;
  /** Genres that were locked in the last time. */
  readonly locked: readonly StyleId[];
  /** Layers whose files do not come until `deliver` says so. `next`: those of a next variation that was changed. */
  readonly held: ReadonlySet<string>;
  /** Styles of which the pack has too little. */
  readonly missing: ReadonlySet<string>;
  /** They have no pad, as in the demo. */
  readonly hidesMissing: boolean;
  /** Parts for which there is only one song. */
  readonly single: ReadonlySet<string>;
  /** Some song fits as a guest. */
  readonly hasGuests: boolean;
  readonly hasLongTitles: boolean;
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
  private locked: readonly StyleId[];
  private phase: 'idle' | 'opening' | 'playing' = 'idle';
  private paused = false;
  private lastS = 0;
  private beat = 0;
  /** Those whose turn has begun. */
  private chapters: Chapter[] = [];
  private next: Next;
  private cues = noCues();
  /** The beats on which everything comes back. */
  private drops: number[] = [];
  /** So many more rounds of what plays were asked for. */
  private rounds = 0;
  /** What was tapped and has not arrived. */
  private awaited: { readonly name: string; readonly go: () => void } | null = null;
  /** The real one works the rows of the grid out for each of these. */
  handReads = 0;

  constructor(session: Session, mixer: Mixer, options: FakeBoothOptions) {
    this.session = session;
    this.mixer = mixer;
    this.options = options;
    this.on = options.on;
    this.locked = options.locked;
    this.next = this.opening();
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
    this.next = this.opening();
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
      this.beat += (passedS * tempoOf(this.chapterAt(this.beat).style)) / 60;
      // What is not there yet comes a phrase later.
      if (this.isLate && this.beat >= this.next.turn[0] - HINGE)
        this.write(this.next.from + PHRASE);
      if (this.beat >= this.next.turn[0]) this.plan();
    }
    this.notify();
  }

  mixNext() {
    if (!this.on) return this.session.mixNext();
    this.options.tapped('mixNext');
    this.write(this.lineAfter(2 * BAR_BEATS));
    this.rounds = 0;
    this.notify();
  }

  lock(style: StyleId) {
    this.options.tapped('lock', style);
    this.locked = STYLES.filter((other) => this.locked.includes(other) !== (other === style));
    const allowed = this.allowed();
    if (!allowed.includes(this.next.style)) this.show([deal(this.styleAfter(), 0)], 0, true);
    if (this.phase === 'playing' && !allowed.includes(this.chapters.at(-1)!.style))
      this.write(Math.min(this.next.from, this.lineAfter(0) + PHRASE));
    this.notify();
  }

  browse(step: 1 | -1) {
    this.options.tapped('browse', step);
    const { seen, at, style, songs } = this.next;
    const another = deal(style, (songs.bed!.number + 1) % SONGS_OF_A_STYLE);
    this.show(at + step < seen.length ? seen : [...seen, another], at + step, true);
    this.notify();
  }

  swap(part: Part) {
    this.options.tapped('swap', part);
    const { seen, at, style, songs } = this.next;
    const number = ((songs[part]?.number ?? -1) + 1) % SONGS_OF_A_STYLE;
    const swapped = { style, songs: { ...songs, [part]: { style, number } } };
    this.show(
      seen.map((one, i) => (i === at ? swapped : one)),
      at,
      true,
    );
    this.notify();
  }

  again() {
    this.options.tapped('again');
    const { rounds, isMost } = this.againView();
    const from = this.next.from + (isMost ? -rounds : 1) * ROUND_BEATS;
    this.write(Math.max(from, this.lineAfter(2 * BAR_BEATS)));
    this.rounds = isMost ? 0 : rounds + 1;
    this.notify();
  }

  toggle(layer: PadLayer) {
    this.options.tapped('toggle', layer);
    const sounds = ['in', 'coming'].includes(this.layerView(layer).state);
    const { style, songs } = this.chapterAt(this.beat);
    const song = songs[partOf(layer)] ?? { style, number: 0 };
    if (sounds) this.cue(layer, null, Math.floor(this.beat) + 1);
    else this.whenThere(layer, () => this.cue(layer, song, this.entryOf(layer)));
    this.notify();
  }

  put(sound: string) {
    this.options.tapped('put', sound);
    const layer = PAD_LAYERS.find((one) => sound.includes(`-${one}-`))!;
    const song = this.songsFor(layer).find((one) => idOf(layer, one) === sound)!;
    for (const one of BED.includes(layer) ? BED : [layer]) this.cue(one, song, this.nextBar());
    this.notify();
  }

  guest() {
    this.options.tapped('guest');
    if (!this.options.hasGuests) return;
    const at = this.nextBar();
    const { style, songs } = this.chapterAt(this.beat);
    this.set('riff', null, at);
    this.set('voice', guestOf(style, songs.bed!.number), at, true);
    this.set('voice', null, at + PHRASE);
    this.notify();
  }

  drop() {
    this.options.tapped('drop');
    this.dropFrom(this.nextBar(), this.chapterAt(this.beat));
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
    const wish = {
      ...this.songs.wish,
      remixer: { on: this.on, chosen: [], styles: this.locked },
    };
    if (!this.on) return { ...this.songs, wish };
    const live = this.phase === 'playing' ? this.liveChapter() : null;
    const coming = live && (this.chapters.find(({ number }) => number > live.number) ?? null);
    const then = coming ?? this.next;
    const until = then.turn[0] - this.beat;
    const playing = coming ? 'TRANSITIONING' : until <= NEAR ? 'PHASE_LOCKING' : 'CRUISING';
    return {
      ...this.songs,
      wish,
      phase: live ? playing : this.phase === 'idle' ? 'IDLE' : 'ANALYZING',
      paused: this.paused,
      live: live && this.deckOf(live, then.turn[1]),
      next: live && this.deckOf(then, then.from + LENGTH, coming !== null),
      bpm: live && tempoOf(this.chapterAt(this.beat).style),
      locked: coming !== null && sharesRoom(coming.style, live!.style),
      mix: coming && {
        share: asShare((this.beat - coming.turn[0]) / (coming.turn[1] - coming.turn[0])),
        lengthS: ((coming.turn[1] - coming.turn[0]) * 60) / tempoOf(live!.style),
      },
      message: this.message(live, coming),
      canStart: this.phase === 'idle',
      canMixNext: playing === 'CRUISING' && !this.isLate,
      songs: 0,
      tracks: [],
      problems: new Map(),
      section: null,
      moods: new Map(),
      jam: this.jamView(live),
    };
  }

  private message(live: Chapter | null, coming: Chapter | null) {
    if (this.phase === 'idle') return null;
    if (!live) return 'Loading…';
    if (coming) return sharesRoom(coming.style, live.style) ? DOING.blend : DOING.echo;
    const drop = this.nextDrop();
    if (drop === null) return null;
    const bars = Math.ceil((drop - this.beat) / BAR_BEATS);
    return `Drop in ${bars} ${bars === 1 ? 'bar' : 'bars'}`;
  }

  private jamView(live: Chapter | null): JamView {
    const { missing, hidesMissing } = this.options;
    const drop = this.nextDrop();
    const guest = this.guestView(live);
    const readHand = () => {
      this.handReads++;
      return live ? PAD_LAYERS.map((layer) => this.rowOf(layer)) : [];
    };
    return {
      layers: PAD_LAYERS.map((layer) => this.layerView(layer)),
      places: (hidesMissing ? STYLES.filter((style) => !missing.has(style)) : STYLES).map(
        (style) => {
          const isNext = live && style === this.next.style;
          const state = style === live?.style ? 'here' : isNext ? 'next' : 'away';
          return {
            style,
            state: missing.has(style) ? 'none' : state,
            isLocked: this.locked.includes(style),
          };
        },
      ),
      next: this.nextView(),
      again: this.againView(),
      guest,
      canCallGuest: live !== null && (guest !== null || this.options.hasGuests),
      isAwake: live !== null,
      dropInBars: drop === null ? null : Math.ceil((drop - this.beat) / BAR_BEATS),
      get hand() {
        return readHand();
      },
      report: { late: 0, longestWaitS: 1.04, bytes: 84_200_000 },
    };
  }

  private nextView(): NextView {
    const { style, songs, turn, at, mine } = this.next;
    const beats = turn[0] - this.beat;
    const before = this.phase === 'playing' ? this.chapters.at(-1)! : null;
    return {
      ...{ style, mine, canGoOn: true, canGoBack: at > 0 },
      state: this.isLate ? 'loading' : 'ready',
      inBars: before && Math.ceil(beats / BAR_BEATS),
      newBpm: before && !sharesRoom(style, before.style) ? Math.round(tempoOf(style)) : null,
      parts: PARTS.map((part) => ({
        part,
        song: this.titleOf(songs[part]),
        style: songs[part]?.style ?? null,
        canSwap: !this.options.single.has(part),
      })),
    };
  }

  private againView(): AgainView {
    const left = this.next.turn[0] - this.beat;
    const rounds = Math.min(this.rounds, Math.ceil(left / ROUND_BEATS));
    const canTap = this.phase === 'playing' && left > 2 * BAR_BEATS;
    return { rounds, isMost: rounds === MOST_ROUNDS, canTap };
  }

  private guestView(live: Chapter | null): JamView['guest'] {
    const voice = live && this.shownIn('voice');
    if (!voice) return null;
    const { style: here, songs } = this.chapterAt(this.beat);
    if (voice.style === here && voice.number === songs.bed!.number) return null;
    const { state, inBeats } = this.layerView('voice');
    const guest = { style: voice.style, song: this.titleOf(voice) };
    if (state === 'coming') return { ...guest, state, inBeats: inBeats! };
    const leaves = this.cues.voice.find(({ at }) => at > this.beat)?.at ?? this.beat + PHRASE;
    return { ...guest, state: 'in', barsLeft: Math.ceil((leaves - this.beat) / BAR_BEATS) };
  }

  private nextDrop(): number | null {
    return this.drops.find((at) => at > this.beat && at - this.beat <= NEAR + BAR_BEATS) ?? null;
  }

  /** What a layer plays, and what is about to change that. */
  private cuesNear(layer: PadLayer) {
    const now = this.cues[layer].findLast(({ at }) => at <= this.beat);
    const then = this.cues[layer].find(({ at }) => at > this.beat);
    return { now, near: then && then.at - this.beat <= NEAR ? then : undefined };
  }

  /** What sounds there, or else what comes. */
  private shownIn(layer: PadLayer): Song | null {
    const { now, near } = this.cuesNear(layer);
    return songOf(now) ?? songOf(near);
  }

  private layerView(layer: PadLayer): LayerView {
    const { now, near } = this.cuesNear(layer);
    const [plays, comes] = [songOf(now), songOf(near)];
    const waits = this.awaited?.name === layer;
    let state: PadState = 'out';
    if (waits) state = 'loading';
    else if (plays) state = near && !comes ? 'leaving' : 'in';
    else if (comes) state = 'coming';
    else if (now?.song === 'none') state = 'none';
    const shown = this.shownIn(layer);
    return {
      ...{ layer, state, style: shown?.style ?? null, song: this.titleOf(shown) },
      inBeats: near ? Math.ceil(near.at - this.beat) : null,
      mine: waits || (near ?? now)?.mine === true,
    };
  }

  private rowOf(layer: PadLayer): HandRow {
    const { state } = this.layerView(layer);
    const { now, near } = this.cuesNear(layer);
    const [plays, comes] = [songOf(now), songOf(near)];
    return {
      layer,
      loops: this.songsFor(layer).map((song) => ({
        ...{ sound: idOf(layer, song), style: song.style, song: this.titleOf(song) },
        state: isSameSong(song, plays) ? state : isSameSong(song, comes) ? 'coming' : 'out',
      })),
    };
  }

  /** The one of the variation first, and then all others. */
  private songsFor(layer: PadLayer): readonly Song[] {
    const { style, songs } = this.chapterAt(this.beat);
    const own = songs[partOf(layer)];
    const others = Array.from({ length: SONGS_OF_A_STYLE }, (_, number) => ({ style, number }));
    return [...(own ? [own] : []), ...others.filter((song) => !isSameSong(song, own))];
  }

  private titleOf(song: Song): string;
  private titleOf(song: Song | null): string | null;
  private titleOf(song: Song | null) {
    if (!song) return null;
    const count = STYLES.indexOf(song.style) * SONGS_OF_A_STYLE + song.number;
    const { length } = FIRST_WORDS;
    const last = LAST_WORDS[(count + Math.floor(count / length)) % length];
    const title = `${FIRST_WORDS[count % length]} ${last}`;
    return this.options.hasLongTitles ? `${title} on the Slow Train to the Coast (Live)` : title;
  }

  private deckOf({ number, style, songs, from }: Chapter, to: number, plays = true): DeckView {
    const bpm = tempoOf(style);
    const seconds = (beats: number) => (Math.max(0, beats) * 60) / bpm;
    const names = [songs.bed, songs.perc, songs.voice].map((song) => this.titleOf(song));
    return {
      track: {
        id: `jam-${number}`,
        title: STYLE[style].name,
        artist: [...new Set(names)].filter(Boolean).join(', '),
      },
      ready: !this.isLate,
      positionS: Math.min(seconds(to - from), seconds(this.beat - from)),
      beat: plays ? this.beat - from : null,
      bpm: plays ? bpm : null,
      beatsPerBar: BAR_BEATS,
      liftBars: [(4 * PHRASE) / BAR_BEATS],
      lengthS: seconds(to - from),
      mixWindow: null,
    };
  }

  private open() {
    this.phase = 'playing';
    this.beat = 0;
    const { style, songs } = this.next;
    this.chapters = [{ number: 0, style, songs, from: 0, turn: [0, 0] }];
    this.cues = noCues();
    this.drops = [];
    this.rounds = 0;
    for (const layer of ['hats', 'band'] as const) this.bring(layer, songs, 0);
    for (const layer of ['kick', 'snare', 'bass'] as const) this.bring(layer, songs, 4 * BAR_BEATS);
    this.bring('perc', songs, PHRASE);
    this.arrange(this.chapters[0]!);
    this.planAfter(LENGTH);
  }

  /** The turn of the next one begins, and another one takes its place on the card. */
  private plan() {
    const { number, style, songs, from, turn } = this.next;
    this.chapters.push({ number, style, songs, from, turn });
    this.rounds = 0;
    this.planAfter(from + LENGTH);
  }

  private planAfter(from: number) {
    const last = this.chapters.at(-1)!;
    const style = this.styleAfter();
    const number = style === last.style ? last.songs.bed!.number + 1 : 0;
    this.next = { ...this.next, number: last.number + 1 };
    this.show([deal(style, number % SONGS_OF_A_STYLE)], 0, false, from);
  }

  /** What opens an evening. */
  private opening(): Next {
    const first = deal(this.allowed()[0]!, 0);
    return { ...first, number: 0, from: 0, turn: [0, 0], seen: [first], at: 0, mine: false };
  }

  private allowed(): readonly StyleId[] {
    const there = STYLES.filter((style) => !this.options.missing.has(style));
    const locked = there.filter((style) => this.locked.includes(style));
    return locked.length ? locked : there;
  }

  private styleAfter(): StyleId {
    const allowed = this.allowed();
    const last = this.chapters.at(-1)?.style;
    if (!last) return allowed[0]!;
    const isNew = this.chapters.slice(-STAYS).some(({ style }) => style !== last);
    const others = allowed.filter((style) => style !== last);
    if (allowed.includes(last) && (isNew || this.chapters.length < STAYS || !others.length))
      return last;
    return STYLE[last].near.find((style) => others.includes(style)) ?? others[0]!;
  }

  /** Puts one of these on the card, on the same line. */
  private show(seen: readonly Variation[], at: number, mine: boolean, from = this.next.from) {
    this.next = { ...this.next, ...seen[at]!, seen, at, mine };
    if (mine && this.options.held.has('next')) this.awaited = { name: 'next', go: () => {} };
    if (this.phase === 'playing') this.write(from);
  }

  private get isLate() {
    return this.awaited?.name === 'next';
  }

  /** The next one begins here: layer by layer in the same tempo, and through two bars without a beat into another. */
  private write(from: number) {
    const { style, songs } = this.next;
    const isSmooth = sharesRoom(style, this.chapters.at(-1)!.style);
    const turn = isSmooth ? ([from, from + PHRASE] as const) : ([from - HINGE, from] as const);
    this.next = { ...this.next, from, turn };
    for (const layer of PAD_LAYERS)
      this.cues[layer] = this.cues[layer].filter(({ at }) => at < turn[0]);
    this.drops = this.drops.filter((at) => at < turn[0]);
    for (const layer of ['riff', 'voice'] as const) this.set(layer, null, turn[0]);
    if (!isSmooth) for (const layer of DRUMS) this.set(layer, null, turn[0]);
    for (const layer of DRUMS) this.bring(layer, songs, from);
    for (const layer of BED) this.bring(layer, songs, from + 4 * BAR_BEATS);
    this.arrange(this.next);
  }

  /** The same small story each time: a lead, a voice, and a drop. */
  private arrange(chapter: Chapter) {
    const { songs, from } = chapter;
    this.bring('riff', songs, from + PHRASE);
    if (songs.riff) this.set('riff', null, from + 2 * PHRASE);
    this.bring('voice', songs, from + 2 * PHRASE);
    this.dropFrom(from + 3.75 * PHRASE, chapter);
  }

  private dropFrom(line: number, { songs }: Variation) {
    const back = line + 4 * BAR_BEATS;
    this.drops.push(back);
    for (const layer of ['kick', 'snare', 'perc', 'bass', 'voice'] as const)
      this.set(layer, null, line);
    for (const layer of ['kick', 'snare', 'perc', 'bass'] as const) this.bring(layer, songs, back);
  }

  /** The listener decides, and what was planned for this layer in the next bars is off. */
  private cue(layer: PadLayer, song: Song | null, at: number) {
    this.cues[layer] = this.cues[layer].filter(
      (cue) => cue.at <= this.beat || cue.at > at + PHRASE,
    );
    this.set(layer, song, at, true);
  }

  private bring(layer: PadLayer, songs: Variation['songs'], at: number) {
    this.set(layer, songs[partOf(layer)] ?? 'none', at);
  }

  private set(layer: PadLayer, song: Cue['song'], at: number, mine = false) {
    this.cues[layer] = [
      ...this.cues[layer].filter((cue) => cue.at !== at),
      { at, song, mine },
    ].sort((a, b) => a.at - b.at);
  }

  private whenThere(name: string, go: () => void) {
    if (this.options.held.has(name)) this.awaited = { name, go };
    else go();
  }

  private readonly nextBar = () => this.nextLine(1);
  private readonly nextLine = (bars: number) =>
    (Math.floor(this.beat / (bars * BAR_BEATS)) + 1) * bars * BAR_BEATS;
  /** A voice waits up to 3 bars more, for a place where its words begin. */
  private readonly entryOf = (layer: PadLayer) =>
    layer === 'voice' ? this.nextLine(4) : this.nextBar();
  /** The first line between two phrases that is at least so far away. */
  private readonly lineAfter = (beats: number) => {
    const { from } = this.chapters.at(-1)!;
    return from + Math.ceil((this.beat + beats - from) / PHRASE) * PHRASE;
  };

  /** The one whose tempo and songs count. */
  private chapterAt(beat: number): Chapter {
    return this.chapters.findLast(({ from }) => from <= beat) ?? this.chapters[0]!;
  }
  /** The one on the left of the screen, which stays there up to the end of the turn. */
  private liveChapter(): Chapter {
    return this.chapters.findLast(({ turn }) => turn[1] <= this.beat) ?? this.chapters[0]!;
  }

  private notify() {
    const view = this.view();
    for (const listener of this.listeners) listener(view);
  }
}

/** Around one song, with the percussion of the one after it. Of three, one has no lead and one has a guest. */
function deal(style: StyleId, number: number): Variation {
  const base = { style, number };
  const songs = {
    ...{ drums: base, hats: base, bed: base },
    perc: { style, number: (number + 1) % SONGS_OF_A_STYLE },
    riff: number % 3 === 1 ? null : base,
    voice: number % 3 === 2 ? guestOf(style, number) : base,
  };
  return { style, songs };
}

/** Of a near genre in the same tempo, or else another song of the same one. */
const guestOf = (style: StyleId, number: number): Song => {
  const near = STYLE[style].near.find((other) => sharesRoom(other, style));
  return near ? { style: near, number } : { style, number: (number + 3) % SONGS_OF_A_STYLE };
};

const noCues = () =>
  Object.fromEntries(PAD_LAYERS.map((layer) => [layer, []])) as unknown as Record<PadLayer, Cue[]>;
const songOf = (cue: Cue | undefined): Song | null =>
  cue === undefined || cue.song === 'none' ? null : cue.song;
