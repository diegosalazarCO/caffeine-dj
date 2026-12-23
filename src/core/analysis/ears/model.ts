// Reads the file that scripts/convert-musicnn.py writes. The layout is described there.
import type { Layer } from './layer.ts';

export interface Model {
  /** What each output stands for. */
  readonly names: readonly string[];
  /** Every number of the picture is multiplied by `scale` first, and then `shift` is added. */
  readonly scale: number;
  readonly shift: number;
  readonly layers: readonly Layer[];
}

interface Header extends Omit<Model, 'layers'> {
  readonly layers: readonly [frames: number, channels: number, outputs: number, Layer['keep']][];
}

export function readModel(file: ArrayBuffer): Model {
  const textBytes = new Uint32Array(file, 0, 1)[0]!;
  const text = Array.from(new Uint8Array(file, 4, textBytes), (byte) => String.fromCharCode(byte));
  const { layers, ...header }: Header = JSON.parse(text.join(''));
  let at = 4 + textBytes;
  const next = (count: number) => {
    const numbers = Float64Array.from(new Float32Array(file, at, count));
    at += 4 * count;
    return numbers;
  };
  return {
    ...header,
    layers: layers.map(([frames, channels, outputs, keep]) => ({
      frames,
      channels,
      outputs,
      keep,
      biases: next(outputs),
      weights: next(outputs * frames * channels),
    })),
  };
}
