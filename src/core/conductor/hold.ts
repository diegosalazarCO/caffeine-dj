import {
  lastSegment,
  beatAt,
  nextLine,
  sourceAt,
  timeOfBar,
  type Deck,
  type Segment,
} from '../deck.ts';
import { PHRASE_BARS, sourceAtBeat } from '../grid.ts';
import { cutBuild } from './cut-build.ts';
import { lockMix } from './lock.ts';
import {
  awaitSong,
  COMMIT_BARS,
  EFFECT_LEAD_S,
  LEAD_S,
  MIN_LEAD_S,
  playing,
  type Cruising,
  type Holding,
  type Step,
} from './state.ts';

/** After this much of the same phrase the music stops rather than repeat itself for ever. */
const MAX_LOOP_BARS = 64;

/** Repeats the last phrase before `endBar`, so that a late track never leaves silence. */
export function startHold(state: Cruising, endBar: number, nowS: number): Step {
  const { live } = state;
  const startBar = Math.max(0, endBar - PHRASE_BARS);
  const fromSourceS = sourceOfBar(live, startBar);
  // The end has passed already when the page was frozen: jump into the loop at once.
  const missed = timeOfBar(live, endBar) < nowS + MIN_LEAD_S;
  const position = positionSoon(live, nowS);
  const segment = missed ? { ...position, sourceS: fromSourceS } : position;
  const [build, endBuild] = cutBuild(state.build, missed ? segment.atS : timeOfBar(live, endBar));
  return [
    {
      ...playing(state),
      phase: 'HOLD_LOOP',
      build,
      live: { ...live, segments: [segment] },
      next: state.next,
      loop: { startBar, endBar, jumps: 0 },
    },
    [
      {
        type: 'loop',
        deck: live.id,
        segment,
        fromSourceS,
        toSourceS: sourceOfBar(live, endBar),
      },
      ...endBuild,
    ],
  ];
}

/** Counts the jumps back, and leaves the loop as soon as the next track is there. */
export function hold(looping: Holding, nowS: number): Step {
  const state = followLoop(looping, nowS);
  const { live, loop, next } = state;
  const bars = loop.endBar - loop.startBar;
  if (next.status === 'ready') {
    const line = nextLine(live, nowS + LEAD_S, bars === PHRASE_BARS ? COMMIT_BARS : 1);
    // Beyond the end the live track jumps back, so wait for the next lap.
    if (line.bar >= loop.endBar) return [state, []];
    const segment = positionSoon(live, nowS);
    const [build, endBuild] = cutBuild(state.build, timeOfBar(live, loop.endBar));
    const [locked, commands] = lockMix({ ...state, build }, next, { line, maxBars: 8 });
    return [locked, [{ type: 'endLoop', deck: live.id, segment }, ...endBuild, ...commands]];
  }
  if (loop.jumps * bars <= MAX_LOOP_BARS) return [state, []];
  const [, endBuild] = cutBuild(state.build, nowS + EFFECT_LEAD_S);
  // The next track is still wanted, and begins as soon as it is there.
  return [awaitSong(state, nowS), [...endBuild, { type: 'stop', deck: live.id }]];
}

function followLoop(state: Holding, nowS: number): Holding {
  let { live, loop } = state;
  const endBeat = loop.endBar * live.analysis.grid.beatsPerBar;
  while (beatAt(live, nowS) >= endBeat) {
    const { rate } = lastSegment(live);
    const atS = timeOfBar(live, loop.endBar);
    const sourceS = sourceOfBar(live, loop.startBar);
    live = { ...live, segments: [{ atS, sourceS, rate }] };
    loop = { ...loop, jumps: loop.jumps + 1 };
  }
  return { ...state, live, loop };
}

/** Where the deck will be once a new command can take effect. */
function positionSoon(deck: Deck, nowS: number): Segment {
  const atS = Math.max(nowS + MIN_LEAD_S, lastSegment(deck).atS);
  return { atS, sourceS: sourceAt(deck, atS), rate: lastSegment(deck).rate };
}

function sourceOfBar({ analysis: { grid } }: Deck, bar: number): number {
  return sourceAtBeat(grid, bar * grid.beatsPerBar);
}
