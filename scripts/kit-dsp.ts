// The studio in which the recordings of our own band are made ready: mixing, filtering, bending, pitch and loudness.
import { asHeard, filtered, type Filter } from '../src/core/dsp/biquad.ts';
import { bend } from '../src/core/dsp/bend.ts';
import { powerToDb } from '../src/core/lib/decibels.ts';
import { smoothStep } from '../src/core/lib/share.ts';
import { peakOf } from '../src/core/lib/signal.ts';

export const RATE = 48_000;
/** One channel, or left and right. */
export type Sound = readonly Float32Array<ArrayBuffer>[];

const perChannel = (
  sound: Sound,
  work: (channel: Float32Array<ArrayBuffer>, side: number) => Float32Array<ArrayBuffer>,
): Sound => sound.map(work);

export const lengthOf = (sound: Sound) => sound[0]!.length;
export const louder = (sound: Sound, gain: number): Sound =>
  perChannel(sound, (channel) => channel.map((x) => x * gain));
export const toMono = (sound: Sound): Sound => [
  sound[0]!.map((_, i) => sound.reduce((sum, channel) => sum + channel[i]!, 0) / sound.length),
];
export const through = (sound: Sound, filters: readonly Filter[] = []): Sound =>
  perChannel(sound, (channel) =>
    filters.reduce((samples, filter) => filtered(samples, filter, RATE), channel),
  );

/** A sound and nothing after it, so many samples in all. One that is longer stays whole. */
export const withSilence = (sound: Sound, length: number): Sound =>
  perChannel(sound, (channel) => {
    const longer = new Float32Array(Math.max(length, channel.length));
    longer.set(channel);
    return longer;
  });

/** Several sounds at once, each as loud and as late as it says. */
export function mixed(parts: readonly { sound: Sound; gain: number; lateS?: number }[]): Sound {
  const lateOf = ({ lateS = 0 }: { lateS?: number }) => Math.round(lateS * RATE);
  const length = Math.max(...parts.map((part) => lengthOf(part.sound) + lateOf(part)));
  return parts[0]!.sound.map((_, side) => {
    const out = new Float32Array(length);
    for (const part of parts)
      part.sound[side]!.forEach((x, i) => (out[i + lateOf(part)]! += part.gain * x));
    return out;
  });
}

/** Bends everything above `knee` so that it never passes `ceiling`. */
export const bent = (sound: Sound, knee: number, ceiling: number): Sound =>
  perChannel(sound, (channel) => channel.map((sample) => bend(sample, knee, ceiling)));

/** Drives a sound into a tape. `full` is the level at which the tape gives what it is named for. */
export function driven(sound: Sound, drive: number, full: number): Sound {
  const most = Math.tanh(drive);
  return perChannel(sound, (channel) =>
    channel.map((x) => (full * Math.tanh((x / full) * drive)) / most),
  );
}

/** Plays a sound at another speed, with a curve through four samples. */
export function atRate(sound: Sound, rate: number): Sound {
  if (rate === 1) return sound;
  return perChannel(sound, (channel) => {
    const at = (i: number) => channel[i] ?? 0;
    return Float32Array.from({ length: Math.floor(channel.length / rate) }, (_, i) => {
      const before = Math.floor(i * rate);
      const part = i * rate - before;
      const [a, b, c, d] = [at(before - 1), at(before), at(before + 1), at(before + 2)];
      const bend = 2 * a - 5 * b + 4 * c - d + part * (3 * (b - c) + d - a);
      return b + 0.5 * part * (c - a + part * bend);
    });
  });
}

/** Lengths in samples that share no factor, so that the echoes never fall on each other. */
const WALLS = [1117, 1361, 1613, 1867, 2083, 2351, 2657, 2903] as const;
/** How much brighter an echo is than the next one. */
const WALL_DAMPING = 0.45;
/** No bass in the room, or it turns to mud. */
const ROOM_FROM: Filter = { kind: 'highPass', hz: 180, q: Math.SQRT1_2 };

/** Adds a small room: eight echoes that feed each other, darker each time round. */
export function inRoom(sound: Sound, deadAfterS: number, amount: number): Sound {
  if (!amount) return sound;
  const sent = through(sound, [ROOM_FROM]);
  const length = lengthOf(sound) + Math.round(deadAfterS * RATE);
  const lines = WALLS.map((wall) => new Float32Array(wall));
  const dull = new Float32Array(WALLS.length);
  const keeps = WALLS.map((wall) => 10 ** ((-3 * wall) / RATE / deadAfterS));
  const out = withSilence(sound, length);
  for (let i = 0; i < length; i++) {
    const echoes = lines.map((line, k) => line[i % WALLS[k]!]!);
    let sum = 0;
    echoes.forEach((echo, k) => {
      dull[k]! += WALL_DAMPING * (echo - dull[k]!);
      sum += dull[k]!;
    });
    lines.forEach((line, k) => {
      const source = sent[k % sent.length]![i] ?? 0;
      line[i % WALLS[k]!] = 0.5 * source + keeps[k]! * (dull[k]! - sum / 4);
    });
    out.forEach((channel, side) => {
      const [a, b, c, d] = [0, 2, 4, 6].map((k) => echoes[k + side]!);
      channel[i]! += amount * (a! + b! - c! + d!);
    });
  }
  return out;
}

/** The loudest `windowS` seconds as a loudness meter hears them, as a gain over both sides. */
export function heardAt(sound: Sound, windowS: number): { gain: number; atS: number } {
  const ears = sound.map((channel) => asHeard(channel, RATE));
  const window = Math.min(lengthOf(sound), Math.round(windowS * RATE));
  let [sum, most, end] = [0, 0, 0];
  for (let i = 0; i < lengthOf(sound); i++) {
    for (const channel of ears) sum += channel[i]! ** 2 - (channel[i - window] ?? 0) ** 2;
    if (sum > most) [most, end] = [sum, i];
  }
  return { gain: Math.sqrt(most / (ears.length * window)), atS: (end - window / 2) / RATE };
}

/** 2 ms. */
const BLOCK = 0.002 * RATE;
/** The power of a sound, block by block. */
const powersOf = (sound: Sound) =>
  Array.from({ length: Math.floor(lengthOf(sound) / BLOCK) }, (_, at) =>
    sound.reduce(
      (sum, channel) =>
        channel.subarray(at * BLOCK, (at + 1) * BLOCK).reduce((power, x) => power + x * x, sum),
      0,
    ),
  );
/** Seconds from the start of a sound to the moment that is felt as the beat: the first with a tenth of the most power. */
export function attackOf(sound: Sound): number {
  const powers = powersOf(sound);
  const most = Math.max(...powers);
  return (powers.findIndex((power) => power > most / 10) * BLOCK) / RATE;
}

/** Seconds to the first sample that is not silence. A string is plucked before its body sounds. */
export function onsetOf(sound: Sound): number {
  const least = 0.03 * peakOf(sound);
  const first = sound.map((channel) => channel.findIndex((x) => Math.abs(x) > least));
  return Math.min(...first.filter((at) => at >= 0)) / RATE;
}

/** A part of a sound. It fades in over `inS`, and out along an S over `outS`. */
export function cut(sound: Sound, fromS: number, lengthS: number, inS: number, outS: number) {
  const from = Math.round(fromS * RATE);
  const length = Math.min(lengthOf(sound) - from, Math.round(lengthS * RATE));
  return perChannel(sound, (channel) =>
    channel
      .slice(from, from + length)
      .map(
        (x, i) => x * Math.min(1, (i + 1) / (inS * RATE)) * smoothStep(0, outS * RATE, length - i),
      ),
  );
}

/** Samples that a sound is later than another one, up to 2 ms, by its first 50 ms. */
export function latenessOf(heard: Float32Array, wanted: Float32Array): number {
  const [reach, length] = [0.002 * RATE, 0.05 * RATE];
  let [best, most] = [0, -Infinity];
  for (let shift = -reach; shift <= reach; shift++) {
    let [same, power] = [0, 0];
    for (let i = reach; i < length; i++) {
      // What ends too soon is as wrong as can be, and not NaN, which would look like no shift at all.
      const x = heard[i + shift] ?? 0;
      same += (wanted[i] ?? 0) * x;
      power += x * x;
    }
    // A note that grows would otherwise look most like its own louder waves.
    const likeness = same / Math.sqrt(power || 1);
    if (likeness > most) [best, most] = [shift, likeness];
  }
  return best;
}

/** How far from where it should be a pitch is looked for. Further away it would be another note. */
const SEARCH_CENTS = 90;
/** The first moments of a pluck are off its note. The ear goes by what follows, while it is loud. */
const [SETTLED_S, LISTEN_S] = [0.05, 0.4];
const LOUD_SHARE = 0.01;

/**
 * The pitch of a recording near the one that is expected, and how loud that tone is against the one an octave below. A bell
 * and a gourd have loud tones that belong to no scale, so a pitch cannot be read off without knowing where to look.
 */
export function pitchNear(sound: Sound, expectedHz: number): { hz: number; overOctaveDb: number } {
  const [mono] = toMono(sound) as [Float32Array<ArrayBuffer>];
  const from = Math.round((onsetOf(sound) + SETTLED_S) * RATE);
  const powers = powersOf([mono.subarray(from, from + Math.round(LISTEN_S * RATE))]);
  const loudest = Math.max(...powers);
  const length = (powers.findLastIndex((power) => power > LOUD_SHARE * loudest) + 1) * BLOCK;
  const powerOf = (hz: number) => {
    const turn = (2 * Math.PI * hz) / RATE;
    let [re, im] = [0, 0];
    for (let i = 0; i < length; i++) {
      const x = mono[from + i]! * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / length));
      re += x * Math.cos(turn * i);
      im += x * Math.sin(turn * i);
    }
    return re * re + im * im;
  };
  let [best, most] = [expectedHz, 0];
  for (let cents = -SEARCH_CENTS; cents <= SEARCH_CENTS; cents += 3) {
    const hz = expectedHz * 2 ** (cents / 1200);
    const power = powerOf(hz);
    if (power > most) [best, most] = [hz, power];
  }
  return { hz: best, overOctaveDb: powerToDb(most / powerOf(best / 2)) };
}
