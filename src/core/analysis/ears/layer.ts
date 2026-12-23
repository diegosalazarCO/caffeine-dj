// The one building block of musicnn: filters that slide over a map and say how much what they see is like them.

/** Rows of `channels` numbers, one row for each frame of time. */
export interface FrameMap {
  readonly frames: number;
  readonly channels: number;
  readonly values: Float64Array;
}

export interface Layer {
  /** What each filter covers. */
  readonly frames: number;
  readonly channels: number;
  /** How many filters there are. */
  readonly outputs: number;
  /** Which answers count. The others become 0. */
  readonly keep: 'positive' | 'negative' | 'all';
  readonly biases: Float64Array;
  /** Filter after filter, each in rows like the map. 64-bit, because JavaScript converts 32-bit numbers on every use. */
  readonly weights: Float64Array;
}

/**
 * Gives the answer of every filter for every frame, with the filter's middle on that frame and zeros before the
 * beginning and after the end. A filter that covers fewer channels than there are also slides over the channels, and
 * its largest answer counts.
 */
export function look(map: FrameMap, layer: Layer): FrameMap {
  const { outputs, biases, keep } = layer;
  const answers = new Float64Array(map.frames * outputs);
  const best = new Float64Array(outputs);
  const view = new Float64Array(layer.frames * layer.channels);
  const before = (layer.frames - 1) >> 1;
  for (let frame = 0; frame < map.frames; frame++) {
    best.fill(-Infinity);
    for (let channel = 0; channel + layer.channels <= map.channels; channel++) {
      cutOut(map, frame - before, channel, layer, view);
      compare(view, layer, best);
    }
    for (let o = 0; o < outputs; o++) {
      const answer = best[o]! + biases[o]!;
      const counts = keep === 'all' || answer > 0 === (keep === 'positive');
      if (counts) answers[frame * outputs + o] = answer;
    }
  }
  return { frames: map.frames, channels: outputs, values: answers };
}

/** Copies the part of the map that a filter sees, so that `compare` finds it in one piece. */
function cutOut(
  map: FrameMap,
  fromFrame: number,
  fromChannel: number,
  size: Layer,
  view: Float64Array,
) {
  for (let row = 0; row < size.frames; row++) {
    const frame = fromFrame + row;
    const from = frame * map.channels + fromChannel;
    const to = row * size.channels;
    const outside = frame < 0 || frame >= map.frames;
    for (let c = 0; c < size.channels; c++) view[to + c] = outside ? 0 : map.values[from + c]!;
  }
}

/** Raises `best` where a filter likes this view more. Nearly all the time goes here, so it takes four at once. */
function compare(view: Float64Array, { outputs, weights }: Layer, best: Float64Array): void {
  const size = view.length;
  let o = 0;
  for (; o + 4 <= outputs; o += 4) {
    const [w0, w1, w2, w3] = [o * size, (o + 1) * size, (o + 2) * size, (o + 3) * size];
    let [a, b, c, d] = [0, 0, 0, 0];
    for (let i = 0; i < size; i++) {
      const seen = view[i]!;
      a += seen * weights[w0 + i]!;
      b += seen * weights[w1 + i]!;
      c += seen * weights[w2 + i]!;
      d += seen * weights[w3 + i]!;
    }
    if (a > best[o]!) best[o] = a;
    if (b > best[o + 1]!) best[o + 1] = b;
    if (c > best[o + 2]!) best[o + 2] = c;
    if (d > best[o + 3]!) best[o + 3] = d;
  }
  for (; o < outputs; o++) {
    let a = 0;
    for (let i = 0; i < size; i++) a += view[i]! * weights[o * size + i]!;
    if (a > best[o]!) best[o] = a;
  }
}
