import type { ConductorState } from '../core/conductor.ts';
import {
  beatAt,
  lastSegment,
  sourceAt,
  type Deck,
  type DeckId,
  type Leaving,
} from '../core/deck.ts';
import { averageBpm, liftBarsOf } from '../core/grid.ts';
import { indexOfValue, valueAtIndex } from '../core/lib/series.ts';
import { asShare } from '../core/lib/share.ts';
import type { Mood } from '../core/mood.ts';
import type { Mix, PlanStyle } from '../core/plan.ts';
import type { Crate, Track } from '../core/ports.ts';
import type { Preset } from '../core/style.ts';
import { hasClearBeat, type BeatsPerBar } from '../core/track.ts';
import { cratesFor, cratesOfDj, moodsOf, type Wish } from '../core/wish.ts';
import type { JamView } from './jam-view.ts';

/** Everything the interface shows. */
export interface SessionView {
  readonly phase: ConductorState['phase'];
  readonly paused: boolean;
  /** The songs cannot be reached right now. */
  readonly offline: boolean;
  readonly live: DeckView | null;
  readonly next: DeckView | null;
  /** Tempo that is heard now, or null when we do not trust our own guess. */
  readonly bpm: number | null;
  /** Both tracks are on the same beat. */
  readonly locked: boolean;
  /** One line about what comes next, or what went wrong. */
  readonly message: string | null;
  readonly canStart: boolean;
  readonly canMixNext: boolean;
  readonly preset: Preset;
  readonly leaving: Leaving;
  readonly crates: readonly Crate[];
  readonly wish: Wish;
  /** How many songs of each mood there are in the crates that take part. */
  readonly moods: ReadonlyMap<Mood, number>;
  /** Null when the library has no songs for it. A new object each time, so look at what is in it. */
  readonly section: SectionView | null;
  /** How many songs fit the wish. */
  readonly songs: number;
  /** The mix that runs or is about to, or null. */
  readonly mix: MixView | null;
  /** The live song and what comes after it, soonest first. For the demo, all its songs: those that
   * fit the wish first. */
  readonly tracks: readonly Track[];
  /** Why a track was skipped, by track id. */
  readonly problems: ReadonlyMap<string, string>;
  /** The pads. Null unless the live Remixer is chosen and the Mac has loops. */
  readonly jam: JamView | null;
}

export interface MixView {
  /** How much of it is over, from 0 to 1. The songs cannot tell: in a bridge the first one ends long before the mix. */
  readonly share: number;
  readonly lengthS: number;
}

/** The songs for one occasion, which can be played alone. */
export interface SectionView {
  /** Nothing else plays now. */
  readonly on: boolean;
  /** How many it has or would have, whatever their mood. */
  readonly songs: number;
}

/** For the start page. The songs of the demo are known to be good, so the browser is the reason. */
export const WRONG_BROWSER =
  'The songs will not play in this browser. Try an up-to-date Chrome or Safari.';

/** For the owner's own files, which nobody has checked. */
export const WRONG_SONGS =
  'These songs will not play. A file may be broken, or this browser too old.';

export const LOST = 'Lost the connection';
export const LOADING = 'Loading…';
export const NO_SOUND = 'The sound did not start. Try again, or reload this page.';

/** What the DJ does while two songs meet, for somebody who has never seen a mixer. */
export const DOING: Readonly<Record<PlanStyle, string>> = {
  blend: 'Blending',
  relay: 'Handing over',
  echo: 'Echoing out',
  sweep: 'Sweeping',
  glitch: 'Glitching',
  bridge: 'Jamming',
  brakeCut: 'Slowing down',
  echoCut: 'Echoing out',
  dropCut: 'Dropping',
  safeFade: 'Fading',
  echoFade: 'Echoing out',
  sinkFade: 'Sinking away',
};

export interface DeckView {
  readonly track: Track;
  readonly ready: boolean;
  /** Seconds in the file. */
  readonly positionS: number;
  /**
   * The beat that is heard now, for what moves with the music. Whole at each beat, and 0 at the first
   * downbeat. A song that is about to start already counts in to its first beat. Null while it only waits
   * for its turn, and when we do not trust our own guess. Knows nothing of the slowing down in a brake cut.
   */
  readonly beat: number | null;
  /** How fast that beat goes. Null where the beat is. */
  readonly bpm: number | null;
  readonly beatsPerBar: BeatsPerBar;
  /**
   * The bars on which the song gets clearly fuller, as at a chorus, in order. Bar `n` begins with beat
   * `n * beatsPerBar`. Empty while nobody has looked, and when we do not trust our own guess.
   */
  readonly liftBars: readonly number[];
  /** Zero until the track has been analysed. */
  readonly lengthS: number;
  /** The part of this track that is mixed, once the mix is settled. */
  readonly mixWindow: { readonly fromS: number; readonly toS: number } | null;
}

/** What the session knows and the conductor does not. */
export interface SessionFacts extends Pick<
  SessionView,
  'paused' | 'offline' | 'crates' | 'wish' | 'moods' | 'section' | 'songs' | 'tracks' | 'problems'
> {
  /** One of the songs that fit will play, as far as we know. */
  readonly canPlay: boolean;
  /** What to say when no song will play. */
  readonly nothingPlays: string;
  /** The next track while it loads or waits. */
  readonly upcoming: Track | null;
  readonly trackOn: (deck: DeckId) => Track | undefined;
}

type MomentFacts = Pick<
  SessionFacts,
  'crates' | 'wish' | 'songs' | 'offline' | 'canPlay' | 'nothingPlays'
>;

export function describeSession(
  state: ConductorState,
  facts: SessionFacts,
  nowS: number,
): SessionView {
  const { canPlay, nothingPlays, upcoming, trackOn, ...shown } = facts;
  const live = 'live' in state ? state.live : null;
  const mix = 'mix' in state ? state.mix : null;
  const arriving = 'arriving' in state ? state.arriving : null;
  const view = (deck: Deck): DeckView | null => {
    const track = trackOn(deck.id);
    return track ? deckView(track, deck, mix, nowS) : null;
  };
  return {
    ...shown,
    phase: state.phase,
    preset: state.preset,
    leaving: state.leaving,
    live: live && view(live),
    next: arriving ? view(arriving) : upcoming && waiting(upcoming, state),
    bpm: live && beatHeard(live, mix, nowS).bpm,
    locked: mix?.plan.beatMatched ?? false,
    mix: mix && {
      share: asShare((nowS - mix.startS) / (mix.endS - mix.startS)),
      lengthS: mix.endS - mix.startS,
    },
    message: describeMoment(state, { ...shown, canPlay, nothingPlays }, nowS),
    canStart: state.phase === 'IDLE' && canPlay,
    canMixNext: state.phase === 'CRUISING' || state.phase === 'HOLD_LOOP',
    jam: null,
  };
}

const NO_BARS: readonly number[] = [];

function deckView(track: Track, deck: Deck, mix: Mix | null, nowS: number): DeckView {
  const lengthS = deck.analysis.musicEndS;
  const inFile = (timeS: number) => Math.min(lengthS, Math.max(0, sourceAt(deck, timeS)));
  // The incoming deck has a position only once it starts; until then it waits at its entry.
  const startS = deck.segments[0].atS;
  const { beat, bpm } = beatHeard(deck, mix, nowS);
  return {
    track,
    ready: true,
    positionS: inFile(Math.max(nowS, startS)),
    beat,
    bpm,
    beatsPerBar: deck.analysis.grid.beatsPerBar,
    liftBars: beat === null ? NO_BARS : liftBarsOf(deck.analysis),
    lengthS,
    mixWindow: mix && { fromS: inFile(Math.max(mix.startS, startS)), toS: inFile(mix.endS) },
  };
}

/** So many beats around the playhead make the tempo that is shown, so that it does not flicker with each beat. */
const TEMPO_BEATS = 4;

/** In a bridge our own band sets the beat for both songs: the first has gone silent, and the next is still to come. */
function beatHeard(deck: Deck, mix: Mix | null, nowS: number): Pick<DeckView, 'beat' | 'bpm'> {
  if (!mix?.plan.drums || nowS < mix.startS || nowS >= mix.endS) {
    const bpm = heardBpm(deck, nowS);
    return { beat: bpm === null ? null : beatAt(deck, nowS), bpm };
  }
  const { beatTimesS, plan } = mix;
  const passed = indexOfValue(beatTimesS, nowS);
  const [from, to] = [
    Math.max(0, passed - TEMPO_BEATS / 2),
    Math.min(plan.beats, passed + TEMPO_BEATS / 2),
  ];
  const [fromS, toS] = [valueAtIndex(beatTimesS, from), valueAtIndex(beatTimesS, to)];
  // The first song counts on from where it was, and the next one arrives at its own count.
  const startsAt =
    deck.id === mix.outgoing
      ? Math.round(beatAt(deck, mix.startS))
      : deck.entryBar * deck.analysis.grid.beatsPerBar - plan.beats;
  return { beat: startsAt + passed, bpm: (60 * (to - from)) / (toS - fromS) };
}

function waiting(track: Track, state: ConductorState): DeckView {
  const ready = 'next' in state && state.next.status === 'ready' ? state.next : null;
  const lengthS = ready?.analysis.musicEndS ?? track.profile?.musicEndS ?? 0;
  const beatsPerBar = (ready?.analysis ?? track.profile)?.grid.beatsPerBar ?? 4;
  const ahead = { positionS: 0, beat: null, bpm: null, liftBars: NO_BARS, mixWindow: null };
  return { ...ahead, track, ready: ready !== null, beatsPerBar, lengthS };
}

function heardBpm(deck: Deck, nowS: number): number | null {
  if (!hasClearBeat(deck.analysis)) return null;
  const beat = beatAt(deck, nowS);
  return (
    averageBpm(deck.analysis.grid, beat - TEMPO_BEATS / 2, beat + TEMPO_BEATS / 2) *
    lastSegment(deck).rate
  );
}

function describeMoment(state: ConductorState, facts: MomentFacts, nowS: number): string | null {
  if (state.phase === 'PHASE_LOCKING') return countdown(state.live, state.mix, nowS);
  if (state.phase === 'TRANSITIONING') return DOING[state.mix.plan.style];
  if (facts.offline) return LOST;
  const missing = facts.canPlay ? null : whatIsMissing(facts);
  switch (state.phase) {
    case 'IDLE':
      if (missing) return facts.songs ? facts.nothingPlays : missing;
      return {
        new: null,
        starved: 'The next track never arrived',
        error: facts.nothingPlays,
        noSound: NO_SOUND,
      }[state.reason];
    case 'ANALYZING':
      return LOADING;
    case 'CRUISING':
      return state.mixRequested && state.next.status === 'loading' ? 'Loading next…' : missing;
    case 'HOLD_LOOP':
      // Once it is there, the mix may still wait for the next lap.
      return state.next.status === 'loading' ? 'Loading next…' : missing;
    case 'DECK_SWAP':
      return missing;
  }
}

/** Why no song of the wish can play. */
function whatIsMissing({ crates, wish, songs }: MomentFacts): string {
  if (songs) return 'These songs will not play';
  const own = cratesOfDj(crates, wish);
  if (!own.length) return 'There are no songs here yet';
  if (!cratesFor(own, wish).length) return 'Every playlist is left out';
  return moodsOf(wish).length > 1 ? 'No songs for these moods yet' : 'No songs for this mood yet';
}

function countdown(live: Deck, { startS }: Mix, nowS: number): string {
  const { beatsPerBar } = live.analysis.grid;
  const bars = Math.ceil((beatAt(live, startS) - beatAt(live, nowS)) / beatsPerBar - 1e-6);
  return `Mixing in ${bars} ${bars === 1 ? 'bar' : 'bars'}`;
}
