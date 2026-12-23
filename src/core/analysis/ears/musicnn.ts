// musicnn by Jordi Pons, trained on 200,000 songs to guess which of 50 tags people gave them. Its shape is from
// models.py at https://github.com/jordipons/musicnn, without what scripts/convert-musicnn.py makes unnecessary.
import { look } from './layer.ts';
import type { FrameMap } from './layer.ts';
import type { Model } from './model.ts';
import { BANDS, FRAMES } from './picture.ts';

/** How sure the network is of each tag, from 0 to 1. */
export function musicnn({ scale, shift, layers }: Model, picture: Float64Array): Float64Array {
  const seen: FrameMap = {
    frames: FRAMES,
    channels: BANDS,
    values: picture.map((loudness) => loudness * scale + shift),
  };
  // Filters of several sizes look at the picture, tall ones for the colour of a sound and long ones for rhythm.
  const found = [sideBySide(layers.slice(0, -5).map((layer) => look(seen, layer)))];
  // Three layers combine what those found, and each adds its answers to those of the one before.
  for (const layer of layers.slice(-5, -2)) {
    const last = found.at(-1)!;
    const answers = look(sideBySide([last, ones(last.frames)]), layer);
    found.push(found.length === 1 ? answers : sum(last, answers));
  }
  // Two layers judge the whole.
  const judged = layers.slice(-2).reduce(look, summary(sideBySide(found)));
  return judged.values.map((answer) => 1 / (1 + Math.exp(-answer)));
}

function sideBySide(maps: readonly FrameMap[]): FrameMap {
  const { frames } = maps[0]!;
  const channels = maps.reduce((total, map) => total + map.channels, 0);
  const values = new Float64Array(frames * channels);
  let to = 0;
  for (const map of maps) {
    for (let frame = 0; frame < frames; frame++) {
      const from = frame * map.channels;
      values.set(map.values.subarray(from, from + map.channels), frame * channels + to);
    }
    to += map.channels;
  }
  return { frames, channels, values };
}

/** Lets a layer add a constant, but only where there is music and not beyond its beginning or end. */
function ones(frames: number): FrameMap {
  return { frames, channels: 1, values: new Float64Array(frames).fill(1) };
}

function sum(a: FrameMap, b: FrameMap): FrameMap {
  return { ...a, values: a.values.map((value, i) => value + b.values[i]!) };
}

/** One frame: the largest value of every channel, and then the means. */
function summary({ frames, channels, values }: FrameMap): FrameMap {
  const all = new Float64Array(2 * channels).fill(-Infinity, 0, channels);
  values.forEach((value, i) => {
    const channel = i % channels;
    all[channel] = Math.max(all[channel]!, value);
    all[channels + channel]! += value / frames;
  });
  return { frames: 1, channels: 2 * channels, values: all };
}
