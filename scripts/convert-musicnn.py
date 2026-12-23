"""Turns musicnn into the one small file that src/core/analysis/ears.ts listens with.

A developer runs this once, never the owner's Mac. The result is in git as local-bridge/ears/musicnn.bin.
musicnn (https://github.com/jordipons/musicnn, ISC licence) comes with its weights:

    python3 -m venv /tmp/musicnn && /tmp/musicnn/bin/pip install tensorflow-cpu
    /tmp/musicnn/bin/pip download --no-deps -d /tmp/musicnn musicnn==0.1.0
    unzip -d /tmp/musicnn /tmp/musicnn/musicnn-0.1.0-py3-none-any.whl
    /tmp/musicnn/bin/python scripts/convert-musicnn.py /tmp/musicnn/musicnn local-bridge/ears/musicnn.bin

What changes, without moving a score by more than 0.00001:

- Of the 561 filters that look at the picture, 497 died in training: their weights are zero, so that they always
  answer the same. They are left out, and with them nine tenths of the work.
- Batch normalisation, a scale and a shift after every layer, goes into the weights and biases around it.
- The shifts, and the answers of dead filters, become the weights of one more input that is always one. It is
  needed because the network sees zeros, not shifted zeros, before the beginning and after the end.
- What only training needs is left out.

The file, little-endian:

    uint32    length of the text that follows, a multiple of 4
    text      ASCII JSON:
                  names    of the outputs of the last layer
                  scale, shift    of the picture
                  layers   for each: frames and channels that a filter covers, how many outputs, and what the
                           layer keeps of its sums: "positive", "negative" or "all"
    float32   for each layer: biases[outputs], then weights[outputs][frames][channels]
"""

import json
import os
import runpy
import sys

os.environ.setdefault('TF_CPP_MIN_LOG_LEVEL', '3')
import numpy as np
import tensorflow as tf

EPSILON = 1e-3  # what TensorFlow adds to every variance
DEAD = 1e-5  # The largest weight of a dead filter is 0.0000002, and of a living one at least 0.0009.
BANKS = 5  # how many layers look at the picture itself


def main(package, out_path):
    names = runpy.run_path(f'{package}/configuration.py')['MSD_LABELS']
    checkpoint = tf.compat.v1.train.NewCheckpointReader(f'{package}/MSD_musicnn/')
    header, arrays = convert(lambda name: checkpoint.get_tensor(name).astype(np.float64))
    text = json.dumps({'names': names, **header}, separators=(',', ':')).encode('ascii')
    text += b' ' * (-len(text) % 4)
    with open(out_path, 'wb') as out:
        out.write(np.array(len(text), '<u4').tobytes() + text)
        for array in arrays:
            out.write(array.astype('<f4').tobytes())


def convert(read):
    layers = []

    def add(weights, biases, keep='positive'):
        """`weights` has the shape [frames, channels, outputs]."""
        layers.append((weights, biases, keep))

    def normalisation(number):
        name = 'batch_normalization' + (f'_{number}' if number else '')
        scale = read(f'{name}/gamma') / np.sqrt(read(f'{name}/moving_variance') + EPSILON)
        return scale, read(f'{name}/beta') - read(f'{name}/moving_mean') * scale

    def convolution(number):
        """Weights and biases with the scale in them, what each filter adds to every answer, and who is alive."""
        name = 'conv2d' + (f'_{number}' if number else '')
        weights, biases = read(f'{name}/kernel')[:, :, 0], read(f'{name}/bias')
        scale, shift = normalisation(number + 1)
        alive = np.abs(weights).max(axis=(0, 1)) > DEAD
        always = shift + np.where(alive, 0, scale * np.maximum(0, biases))
        return weights * scale * alive, biases * scale * alive, always, alive, scale > 0

    # The filters that look at the picture, in five sizes.
    order, always = [], []
    for number in range(BANKS):
        weights, biases, constants, alive, rising = convolution(number)
        for keep, chosen in (('positive', alive & rising), ('negative', alive & ~rising)):
            if chosen.any():
                add(weights[:, :, chosen], biases[chosen], keep)
                order.append(np.flatnonzero(chosen) + sum(map(len, always)))
        always.append(constants)
    order, always = np.concatenate(order), np.concatenate(always)

    # Three layers that look at what those found. Each adds its answers to those of the one before.
    pooled_order, pooled_always, before = [order], [always], 0
    inputs, constants = order, always
    for number in range(BANKS, BANKS + 3):
        weights, biases, added, _, rising = convolution(number)
        assert (rising | (biases == 0)).all()
        ones = (weights * constants[:, None]).sum(axis=1, keepdims=True)
        add(np.concatenate([weights[:, inputs], ones], axis=1), biases)
        before = before + added
        inputs, constants = np.arange(len(before)), before
        pooled_order.append(inputs + sum(map(len, pooled_always)))
        pooled_always.append(constants)

    # The loudest and the mean answer of everything so far, which the original lists in turns.
    order, always = np.concatenate(pooled_order), np.concatenate(pooled_always)
    scale, shift = normalisation(9)
    weights = read('dense/kernel')
    biases = read('dense/bias') + (np.repeat(always, 2) * scale + shift) @ weights
    weights = weights * scale[:, None]
    add(np.concatenate([weights[2 * order], weights[2 * order + 1]])[None], biases)

    scale, shift = normalisation(10)
    weights = read('dense_1/kernel')
    add((weights * scale[:, None])[None], read('dense_1/bias') + shift @ weights, 'all')

    scale, shift = normalisation(0)
    shapes = [[*weights.shape, keep] for weights, _, keep in layers]
    arrays = [part for weights, biases, _ in layers for part in (biases, weights.transpose(2, 0, 1))]
    return {'scale': scale.item(), 'shift': shift.item(), 'layers': shapes}, arrays


if __name__ == '__main__':
    main(*sys.argv[1:])
