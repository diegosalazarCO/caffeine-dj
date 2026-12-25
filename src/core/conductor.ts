import { bandGenres, cruise } from './conductor/cruise.ts';
import { releaseBuild, startBuild } from './conductor/build.ts';
import { hold } from './conductor/hold.ts';
import {
  awaitSong,
  initialState,
  memory,
  MIN_LEAD_S,
  playing,
  type Command,
  type ConductorEvent,
  type ConductorState,
  type Happening,
  type OnAir,
  type SetOptions,
  type Step,
} from './conductor/state.ts';
import { nextBeatLine } from './conductor/timeline.ts';
import type { Deck, Segment } from './deck.ts';
import { deckStart, type LoadedTrack } from './transition.ts';

export { bandGenres, initialState };
export type { Command, ConductorState, Happening, SetOptions };

/** Three broken files in a row at the start: something else is wrong, so stop and say so. */
export const MAX_FAILED_LOADS = 3;
/** The pad's effects need this long to fade without a click. */
export const PAD_HOME_S = 0.1;

/**
 * The autonomous DJ: one event in, the next state and what to do about it out. Send it a `tick`
 * several times a second. Everything it asks for is far enough ahead for a tick to be a second late.
 */
export function step(state: ConductorState, event: ConductorEvent): Step {
  const [settled, first] = passTime(state, event.now);
  const [informed, second] = respond(settled, event);
  const [decided, third] = decide(informed, event.now);
  return [decided, [...first, ...second, ...third]];
}

/** When the pad has to be neutral after the listener lets go: the first quarter beat it can reach. */
export function padHomeS(state: ConductorState, nowS: number): number {
  const earliestS = nowS + PAD_HOME_S;
  return 'live' in state ? nextBeatLine(state, earliestS, 1 / 4).timeS : earliestS;
}

/** Brings the state up to date with what has been heard since the last event. */
function passTime(state: ConductorState, nowS: number): Step {
  if (state.phase === 'IDLE' || state.phase === 'ANALYZING') return [state, []];
  const build = state.build && nowS >= state.build.endS ? null : state.build;
  if (state.phase !== 'PHASE_LOCKING' && state.phase !== 'TRANSITIONING')
    return [{ ...state, build }, []];
  const { mix, arriving, live } = state;
  if (nowS < mix.startS) return [{ ...state, build }, []];
  if (nowS < mix.endS) return [{ ...state, build, phase: 'TRANSITIONING' }, []];
  return [
    { ...playing(state), build, phase: 'DECK_SWAP', live: arriving, touched: null },
    [{ type: 'release', deck: live.id }],
  ];
}

function respond(state: ConductorState, event: ConductorEvent): Step {
  if (event.type === 'setPreset') return [{ ...state, preset: event.preset }, []];
  if (event.type === 'setLeaving') return [{ ...state, leaving: event.leaving }, []];
  switch (state.phase) {
    case 'IDLE':
      if (event.type !== 'start') return [state, []];
      return [awaitSong(state, event.now), [{ type: 'loadNext' }]];
    case 'ANALYZING':
      if (event.type === 'loaded') return playFirst(state, event);
      if (event.type === 'soundFailed')
        return [{ ...memory(state), phase: 'IDLE', reason: 'noSound' }, []];
      if (event.type === 'nothingLeft')
        return [{ ...memory(state), phase: 'IDLE', reason: 'starved' }, []];
      if (event.type === 'queueChanged')
        return [state, [{ type: 'evictNext' }, { type: 'loadNext' }]];
      if (event.type !== 'loadFailed') return [state, []];
      if (state.failedLoads + 1 >= MAX_FAILED_LOADS)
        return [{ ...memory(state), phase: 'IDLE', reason: 'error' }, []];
      return [{ ...state, failedLoads: state.failedLoads + 1 }, [{ type: 'loadNext' }]];
    default:
      return respondOnAir(state, event);
  }
}

function respondOnAir(state: OnAir, event: ConductorEvent): Step {
  if (event.type === 'buildDown') return startBuild(state, event.now);
  if (event.type === 'buildUp') return releaseBuild(state, event.now);
  if (state.phase === 'DECK_SWAP' && event.type === 'deckReleased')
    return [
      { ...playing(state), phase: 'CRUISING', next: { status: 'loading' } },
      [{ type: 'loadNext' }],
    ];
  if (state.phase !== 'CRUISING' && state.phase !== 'HOLD_LOOP') return [state, []];
  switch (event.type) {
    case 'loaded': {
      const { deck, analysis } = event;
      return [{ ...state, next: { status: 'ready', deck, analysis } }, []];
    }
    case 'loadFailed':
      return [state, [{ type: 'loadNext' }]];
    case 'queueChanged':
      return [
        { ...state, next: { status: 'loading' } },
        [{ type: 'evictNext' }, { type: 'loadNext' }],
      ];
    case 'mixNext':
      return [{ ...state, mixRequested: true }, []];
    default:
      return [state, []];
  }
}

function decide(state: ConductorState, nowS: number): Step {
  if (state.phase === 'CRUISING') return cruise(state, nowS);
  if (state.phase === 'HOLD_LOOP') return hold(state, nowS);
  if (state.phase === 'ANALYZING' && nowS >= state.untilS)
    return [{ ...memory(state), phase: 'IDLE', reason: 'starved' }, [{ type: 'evictNext' }]];
  return [state, []];
}

function playFirst(
  state: ConductorState,
  { now, deck, analysis }: LoadedTrack & { now: number },
): Step {
  const segment: Segment = { atS: now + MIN_LEAD_S, sourceS: 0, rate: 1 };
  const live: Deck = { id: deck, analysis, segments: [segment], entryBar: 0 };
  return [
    {
      ...memory(state),
      phase: 'CRUISING',
      live,
      next: { status: 'loading' },
      build: null,
      mixRequested: false,
      touched: null,
    },
    [{ type: 'play', start: deckStart({ deck, analysis }, [segment]) }, { type: 'loadNext' }],
  ];
}
