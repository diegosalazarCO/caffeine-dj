import { ROOMS, type Layer, type Sound, type SoundId } from '../core/jam/loops.ts';
import { frameOf, type Beat, type Clip, type Score } from '../core/jam/score.ts';

/**
 * How long a sound of each layer takes to come and to go. The old one and the new one cross over just before the line,
 * so that the line itself is whole. Any faster clicks: a low note sooner than others, and a voice in the middle of a word.
 */
export const EDGE_FRAMES: Readonly<Record<Layer, number>> = {
  kick: 384,
  snare: 240,
  hats: 240,
  perc: 240,
  bass: 576,
  band: 240,
  riff: 240,
  voice: 1440,
  fx: 240,
};

/** The Mac leaves so much silence before the pickup of a voice and after its ending. */
const SILENT_FRAMES = 4_800;

/** The ending of a voice and the pickup of its next round may lie over each other for so long: a last word, but no whole line. */
const TOGETHER_FRAMES = 24_000;

/** A clip without an end that does not go round by itself is planned so far ahead: more than a voice ever sings. */
const ROUNDS_AHEAD_BEATS = 64;

/** One start of one file: a loop for as long as it goes round, or a single pass of a voice or an effect. */
export interface StrandPlan {
  /** Which clip, and which pass of it. The same from score to score. */
  readonly name: string;
  readonly layer: Layer;
  readonly sound: SoundId;
  /** Where it has to be whole, and where the file is by then. */
  readonly lineFrame: number;
  readonly readFrame: number;
  /** The file starts so much before the line, with a pickup or only to fade in. */
  readonly earlyFrames: number;
  /** The part of the file that goes round. Null for a single pass. */
  readonly loop: readonly [fromFrame: number, toFrame: number] | null;
  /** From here on something can be heard of it. */
  readonly heardFrame: number;
  /** Where the last beat of a pass is over, and its ending begins. Infinity for a loop. */
  readonly bodyEndFrame: number;
  /** From here on it is silent. Infinity for a loop that goes on. */
  readonly endFrame: number;
}

export const nameOf = ({ layer, sound, from, anchor }: Clip): string =>
  [layer, sound, from, anchor].join(' ');

/** Everything that has to start or go on for this score. `soundOf` knows only those that can sound. */
export function strandsOf(
  score: Score,
  soundOf: (id: SoundId) => Sound | undefined,
): readonly StrandPlan[] {
  const strands = score.clips.flatMap((clip) => {
    const sound = soundOf(clip.sound);
    // Before the line of the score, what was sent before counts. So a clip that is new comes in there.
    const from = Math.max(clip.from, score.from);
    if (!sound || (clip.to !== null && clip.to <= from)) return [];
    const at = (beat: Beat) => frameOf(score.tempo, beat);
    return sound.once ? passesOf(clip, sound, from, at) : [loopOf(clip, sound, from, at)];
  });
  const voices = strands
    .filter(({ layer }) => layer === 'voice')
    .toSorted((a, b) => a.lineFrame - b.lineFrame);
  const others = strands.filter(({ layer }) => layer !== 'voice');
  return [
    ...others.map((one) => (one.layer === 'riff' ? makeRoom(one, voiceAfter(one, voices)) : one)),
    ...voices.map((voice, i) =>
      mayFinish(voice, voices[i + 1]) ? voice : makeRoom(voice, voices[i + 1]),
    ),
  ];
}

/** Where a riff or another voice has to be gone when this voice is heard. */
export const goneFor = ({ layer, heardFrame }: StrandPlan): number =>
  heardFrame + EDGE_FRAMES[layer];

type FrameOf = (beat: Beat) => number;

function loopOf(clip: Clip, sound: Sound, from: Beat, at: FrameOf): StrandPlan {
  const { beatFrames } = ROOMS[sound.room];
  const lineFrame = at(from);
  const readFrame = sound.lead + ((from - clip.anchor) % sound.beats) * beatFrames;
  const earlyFrames = Math.min(EDGE_FRAMES[clip.layer], readFrame);
  return {
    ...{ name: nameOf(clip), layer: clip.layer, sound: sound.id },
    ...{ lineFrame, readFrame, earlyFrames, heardFrame: lineFrame - earlyFrames },
    loop: [sound.lead, sound.lead + sound.beats * beatFrames],
    bodyEndFrame: Infinity,
    endFrame: clip.to === null ? Infinity : at(clip.to),
  };
}

/** What sounds once is started anew for each pass, so that each has its pickup. */
function passesOf(clip: Clip, sound: Sound, from: Beat, at: FrameOf): StrandPlan[] {
  const { anchor, to } = clip;
  const until = to ?? from + ROUNDS_AHEAD_BEATS;
  const passes: StrandPlan[] = [];
  const first = anchor + Math.floor((from - anchor) / sound.beats) * sound.beats;
  for (let start = first; start < until; start += sound.beats)
    passes.push(passOf(clip, sound, start, Math.max(from, start), at));
  return passes;
}

/** The pass that has its first beat at `start` and comes in at `from`. */
function passOf(
  clip: Clip,
  { id, room, beats, lead, tail }: Sound,
  start: Beat,
  from: Beat,
  at: FrameOf,
): StrandPlan {
  const { beatFrames } = ROOMS[room];
  const lineFrame = at(from);
  const readFrame = lead + (from - start) * beatFrames;
  const isWhole = from === start;
  const earlyFrames = isWhole ? lead : Math.min(EDGE_FRAMES[clip.layer], readFrame);
  const bodyEndFrame = lineFrame + (start + beats - from) * beatFrames;
  return {
    ...{ name: `${nameOf(clip)} ${start}`, layer: clip.layer, sound: id },
    ...{ lineFrame, readFrame, earlyFrames, loop: null },
    heardFrame: lineFrame - (isWhole ? Math.max(0, lead - SILENT_FRAMES) : earlyFrames),
    bodyEndFrame,
    // Its ending is heard only when it may finish.
    endFrame: clip.to !== null && clip.to < start + beats ? at(clip.to) : bodyEndFrame + tail,
  };
}

/** The first one that comes when a riff is over. Where a score wants both at once, the riff stays. */
const voiceAfter = ({ endFrame }: StrandPlan, voices: readonly StrandPlan[]) =>
  voices.find(({ lineFrame }) => lineFrame >= endFrame);

/**
 * Whether a voice may say its last word while its own next round begins, like a second take of a singer: a cut word is worse.
 * But where the two would sing over each other for longer, the first one leaves as for any other voice.
 */
export const mayFinish = (voice: StrandPlan, next: StrandPlan | undefined): boolean =>
  next?.sound === voice.sound &&
  next.lineFrame === voice.bodyEndFrame &&
  voice.endFrame - SILENT_FRAMES - next.heardFrame <= TOGETHER_FRAMES;

/** Nothing else sings during the pickup of a voice, so what comes before it leaves there and not on its line. */
const makeRoom = (strand: StrandPlan, voice: StrandPlan | undefined): StrandPlan =>
  voice ? { ...strand, endFrame: Math.min(strand.endFrame, goneFor(voice)) } : strand;
