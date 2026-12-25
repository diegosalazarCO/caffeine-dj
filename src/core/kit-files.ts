// Written by `scripts/build-kits.ts`: where each recording lies in the files of `public/kits/`. Do not edit it by hand.
import type { Instrument } from './dsp/kit.ts';
import type { Genre } from './genre.ts';

/** One recording inside the file of its kit. Seconds, never samples: a phone may run at another rate. */
export interface KitTake {
  readonly fromS: number;
  readonly lengthS: number;
  /** From `fromS` to the moment that is felt as the beat. For `swell`, to the middle of its loudest quarter second. */
  readonly attackS: number;
  /**
   * Brings it to the loudness of the computed voice at gain 1, for a chord or a tune when that plays the same note. The gain of
   * the hit comes on top, also for a soft take, which is made for hits that `SOFT` has turned down already.
   */
  readonly gain: number;
  readonly isSoft?: true;
  /**
   * What was measured, not what the file name says. For a power chord its root. Two takes of one note are some cents apart,
   * so whoever looks for the nearest has to take all within half a semitone of it, or would always play the same one.
   */
  readonly hz?: number;
}

export interface KitSounds {
  /** Mono sounds are kept as one channel. */
  readonly channels: 1 | 2;
  /** -1 left to 1 right. Only for mono. */
  readonly pan?: number;
  readonly takes: readonly KitTake[];
}

export interface KitFile {
  /** Name in `public/kits/`, with a hash of its content. */
  readonly file: string;
  readonly sounds: Partial<Record<Instrument, KitSounds>>;
}

/** A genre or an instrument that is missing here plays its computed voice. */
export const KIT_FILES: Partial<Record<Genre, KitFile>> = {
  rock: {
    file: 'rock-d5fc5e10.webm',
    sounds: {
      crash: {
        channels: 2,
        takes: [
          { fromS: 0.03, lengthS: 2, attackS: 0, gain: 1.4804 },
          { fromS: 2.06, lengthS: 2, attackS: 0, gain: 1.5413 },
        ],
      },
      swell: {
        channels: 2,
        takes: [{ fromS: 4.09, lengthS: 2.240979, attackS: 2.21098, gain: 1.6878 }],
      },
      tambourine: {
        channels: 1,
        pan: 0.3,
        takes: [
          { fromS: 6.360979, lengthS: 0.305521, attackS: 0.00552, gain: 1.2343 },
          { fromS: 6.6965, lengthS: 0.305625, attackS: 0.00563, gain: 1.2355 },
          { fromS: 7.032125, lengthS: 0.30575, attackS: 0.00575, gain: 1.1488 },
          { fromS: 7.367875, lengthS: 0.307104, attackS: 0.0071, gain: 0.9269, isSoft: true },
          { fromS: 7.704979, lengthS: 0.307479, attackS: 0.00748, gain: 0.9604, isSoft: true },
        ],
      },
      cowbell: {
        channels: 1,
        pan: 0.35,
        takes: [
          { fromS: 8.042458, lengthS: 0.406458, attackS: 0.00646, gain: 0.9298 },
          { fromS: 8.478917, lengthS: 0.4065, attackS: 0.0065, gain: 0.9297 },
          { fromS: 8.915417, lengthS: 0.405, attackS: 0.005, gain: 0.9315 },
          { fromS: 9.350417, lengthS: 0.405, attackS: 0.005, gain: 0.94 },
        ],
      },
      rockKick: {
        channels: 1,
        takes: [
          { fromS: 9.785417, lengthS: 0.502, attackS: 0.002, gain: 1.8268 },
          { fromS: 10.317417, lengthS: 0.502, attackS: 0.002, gain: 1.8103 },
          { fromS: 10.849417, lengthS: 0.502, attackS: 0.002, gain: 1.8407 },
          { fromS: 11.381417, lengthS: 0.502, attackS: 0.002, gain: 1.8565 },
          { fromS: 11.913417, lengthS: 0.502, attackS: 0.002, gain: 1.8476 },
          { fromS: 12.445417, lengthS: 0.502, attackS: 0.002, gain: 1.8484 },
        ],
      },
      rockSnare: {
        channels: 2,
        takes: [
          { fromS: 12.977417, lengthS: 0.6, attackS: 0, gain: 1.745 },
          { fromS: 13.607417, lengthS: 0.6, attackS: 0, gain: 1.8016 },
          { fromS: 14.237417, lengthS: 0.6, attackS: 0, gain: 1.8218 },
          { fromS: 14.867417, lengthS: 0.6, attackS: 0, gain: 1.817 },
          { fromS: 15.497417, lengthS: 0.6, attackS: 0, gain: 1.8433, isSoft: true },
          { fromS: 16.127417, lengthS: 0.6, attackS: 0, gain: 1.9516, isSoft: true },
        ],
      },
      rockHat: {
        channels: 1,
        takes: [
          { fromS: 16.757417, lengthS: 0.35, attackS: 0, gain: 0.7012 },
          { fromS: 17.137417, lengthS: 0.35, attackS: 0, gain: 0.6625 },
          { fromS: 17.517417, lengthS: 0.35, attackS: 0, gain: 0.6351 },
          { fromS: 17.897417, lengthS: 0.35, attackS: 0, gain: 0.696 },
          { fromS: 18.277417, lengthS: 0.352, attackS: 0.002, gain: 1.2354, isSoft: true },
          { fromS: 18.659417, lengthS: 0.352, attackS: 0.002, gain: 1.4691, isSoft: true },
          { fromS: 19.041417, lengthS: 0.352, attackS: 0.002, gain: 1.4917, isSoft: true },
        ],
      },
      highTom: {
        channels: 1,
        takes: [
          { fromS: 19.423417, lengthS: 0.9, attackS: 0, gain: 1.8734 },
          { fromS: 20.353417, lengthS: 0.9, attackS: 0, gain: 1.8418 },
          { fromS: 21.283417, lengthS: 0.9, attackS: 0, gain: 1.9864 },
        ],
      },
      lowTom: {
        channels: 1,
        takes: [
          { fromS: 22.213417, lengthS: 1, attackS: 0, gain: 1.7803 },
          { fromS: 23.243417, lengthS: 1, attackS: 0, gain: 1.9334 },
          { fromS: 24.273417, lengthS: 1, attackS: 0, gain: 2.0303 },
        ],
      },
      picked: {
        channels: 1,
        takes: [
          { fromS: 25.303417, lengthS: 1.40325, attackS: 0.00325, gain: 0.9619, hz: 41.06 },
          { fromS: 26.736667, lengthS: 1.403229, attackS: 0.00323, gain: 0.9307, hz: 41.06 },
          { fromS: 28.169896, lengthS: 1.403167, attackS: 0.00317, gain: 1.0539, hz: 58.07 },
          { fromS: 29.603063, lengthS: 1.403271, attackS: 0.00327, gain: 1.0536, hz: 58.17 },
          { fromS: 31.036333, lengthS: 1.40325, attackS: 0.00325, gain: 0.96, hz: 82.12 },
          { fromS: 32.469583, lengthS: 1.403146, attackS: 0.00315, gain: 0.8427, hz: 116.54 },
        ],
      },
      chug: {
        channels: 1,
        pan: -0.2,
        takes: [
          { fromS: 33.902729, lengthS: 0.503458, attackS: 0.00346, gain: 0.4314, hz: 82.41 },
          { fromS: 34.436188, lengthS: 0.502, attackS: 0.002, gain: 0.4533, hz: 82.26 },
          { fromS: 34.968187, lengthS: 0.502, attackS: 0.002, gain: 0.3917, hz: 98 },
          { fromS: 35.500188, lengthS: 0.502, attackS: 0.002, gain: 0.4182, hz: 98 },
          { fromS: 36.032187, lengthS: 0.502, attackS: 0.002, gain: 0.5267, hz: 116.54 },
          { fromS: 36.564188, lengthS: 0.502, attackS: 0.002, gain: 0.4375, hz: 116.54 },
          { fromS: 37.096187, lengthS: 0.502, attackS: 0.002, gain: 0.4092, hz: 138.83 },
          { fromS: 37.628188, lengthS: 0.502, attackS: 0.002, gain: 0.4045, hz: 138.59 },
        ],
      },
      strum: {
        channels: 1,
        pan: 0.2,
        takes: [
          { fromS: 38.160187, lengthS: 2.403292, attackS: 0.00329, gain: 0.5794, hz: 82.12 },
          { fromS: 40.593479, lengthS: 2.403271, attackS: 0.00327, gain: 0.6841, hz: 97.83 },
          { fromS: 43.02675, lengthS: 2.403167, attackS: 0.00317, gain: 0.6361, hz: 116.54 },
          { fromS: 45.459917, lengthS: 2.402, attackS: 0.002, gain: 0.6092, hz: 139.07 },
        ],
      },
      twang: {
        channels: 1,
        pan: 0.1,
        takes: [
          { fromS: 47.891917, lengthS: 1.202, attackS: 0.002, gain: 1.1497, hz: 195.66 },
          { fromS: 49.123917, lengthS: 1.203188, attackS: 0.00319, gain: 1.2102, hz: 232.68 },
          { fromS: 50.357104, lengthS: 1.202, attackS: 0.002, gain: 1.0631, hz: 277.66 },
          { fromS: 51.589104, lengthS: 1.202, attackS: 0.002, gain: 0.7514, hz: 329.63 },
          { fromS: 52.821104, lengthS: 1.202, attackS: 0.002, gain: 0.7667, hz: 392.68 },
          { fromS: 54.053104, lengthS: 1.203313, attackS: 0.00331, gain: 0.7864, hz: 466.16 },
          { fromS: 55.286417, lengthS: 1.2, attackS: 0, gain: 0.7496, hz: 555.33 },
        ],
      },
    },
  },
  jazz: {
    file: 'jazz-2b8247da.webm',
    sounds: {
      crash: {
        channels: 2,
        takes: [
          { fromS: 0.03, lengthS: 2, attackS: 0, gain: 1.4929 },
          { fromS: 2.06, lengthS: 2, attackS: 0, gain: 1.5544 },
        ],
      },
      swell: {
        channels: 2,
        takes: [{ fromS: 4.09, lengthS: 2.240979, attackS: 2.21098, gain: 1.6878 }],
      },
      rim: {
        channels: 1,
        takes: [
          { fromS: 6.360979, lengthS: 0.35, attackS: 0, gain: 1.6793 },
          { fromS: 6.740979, lengthS: 0.35, attackS: 0, gain: 1.6611 },
          { fromS: 7.120979, lengthS: 0.352, attackS: 0.002, gain: 1.6484 },
          { fromS: 7.502979, lengthS: 0.35, attackS: 0, gain: 1.5313 },
        ],
      },
      shaker: {
        channels: 1,
        pan: -0.25,
        takes: [
          { fromS: 7.882979, lengthS: 0.167333, attackS: 0.00733, gain: 1.5682 },
          { fromS: 8.080312, lengthS: 0.165333, attackS: 0.00533, gain: 1.7232 },
          { fromS: 8.275646, lengthS: 0.170833, attackS: 0.01083, gain: 1.7641 },
          { fromS: 8.476479, lengthS: 0.2, attackS: 0.04, gain: 1.6846, isSoft: true },
          { fromS: 8.706479, lengthS: 0.192, attackS: 0.032, gain: 1.618, isSoft: true },
          { fromS: 8.928479, lengthS: 0.196, attackS: 0.036, gain: 1.5499, isSoft: true },
        ],
      },
      softKick: {
        channels: 1,
        takes: [
          { fromS: 9.154479, lengthS: 0.452, attackS: 0.002, gain: 1.3326 },
          { fromS: 9.636479, lengthS: 0.452, attackS: 0.002, gain: 1.3254 },
          { fromS: 10.118479, lengthS: 0.452, attackS: 0.002, gain: 1.3273 },
          { fromS: 10.600479, lengthS: 0.452, attackS: 0.002, gain: 1.4257 },
          { fromS: 11.082479, lengthS: 0.452, attackS: 0.002, gain: 1.9798, isSoft: true },
          { fromS: 11.564479, lengthS: 0.452, attackS: 0.002, gain: 2.3128, isSoft: true },
        ],
      },
      brush: {
        channels: 1,
        takes: [
          { fromS: 12.046479, lengthS: 0.504, attackS: 0.004, gain: 1.4033 },
          { fromS: 12.580479, lengthS: 0.502, attackS: 0.002, gain: 1.3161 },
          { fromS: 13.112479, lengthS: 0.506, attackS: 0.006, gain: 1.5526 },
          { fromS: 13.648479, lengthS: 0.504, attackS: 0.004, gain: 1.6661, isSoft: true },
          { fromS: 14.182479, lengthS: 0.506, attackS: 0.006, gain: 1.8199, isSoft: true },
          { fromS: 14.718479, lengthS: 0.504, attackS: 0.004, gain: 1.962, isSoft: true },
        ],
      },
      ride: {
        channels: 2,
        takes: [
          { fromS: 15.252479, lengthS: 1, attackS: 0, gain: 0.9205 },
          { fromS: 16.282479, lengthS: 1, attackS: 0, gain: 0.8981 },
          { fromS: 17.312479, lengthS: 1, attackS: 0, gain: 0.9333 },
          { fromS: 18.342479, lengthS: 1, attackS: 0, gain: 1.7219, isSoft: true },
          { fromS: 19.372479, lengthS: 1, attackS: 0, gain: 1.9368, isSoft: true },
        ],
      },
      pedalHat: {
        channels: 1,
        takes: [
          { fromS: 20.402479, lengthS: 0.302, attackS: 0.002, gain: 0.2588 },
          { fromS: 20.734479, lengthS: 0.302, attackS: 0.002, gain: 0.2899 },
          { fromS: 21.066479, lengthS: 0.302, attackS: 0.002, gain: 0.3688 },
        ],
      },
      upright: {
        channels: 1,
        takes: [
          { fromS: 21.398479, lengthS: 1.003396, attackS: 0.0034, gain: 1.403, hz: 38.42 },
          { fromS: 22.431875, lengthS: 1.003292, attackS: 0.00329, gain: 1.2577, hz: 45.93 },
          { fromS: 23.465167, lengthS: 1.003208, attackS: 0.00321, gain: 1.1622, hz: 54.62 },
          { fromS: 24.498375, lengthS: 1.003313, attackS: 0.00331, gain: 1.1482, hz: 54.81 },
          { fromS: 25.531688, lengthS: 1.003062, attackS: 0.00306, gain: 0.7998, hz: 64.62 },
          { fromS: 26.56475, lengthS: 1.003271, attackS: 0.00327, gain: 1.082, hz: 78.05 },
          { fromS: 27.598021, lengthS: 1.003708, attackS: 0.00371, gain: 1.7556, hz: 92.82 },
          { fromS: 28.631729, lengthS: 1.003313, attackS: 0.00331, gain: 1.1669, hz: 109.81 },
        ],
      },
      keys: {
        channels: 1,
        pan: -0.15,
        takes: [
          { fromS: 29.665042, lengthS: 1.8, attackS: 0, gain: 1.2842, hz: 207.65 },
          { fromS: 31.495042, lengthS: 1.8, attackS: 0, gain: 1.0951, hz: 261.63 },
          { fromS: 33.325042, lengthS: 1.8, attackS: 0, gain: 0.9551, hz: 329.63 },
          { fromS: 35.155042, lengthS: 1.8, attackS: 0, gain: 0.8226, hz: 415.3 },
          { fromS: 36.985042, lengthS: 1.8, attackS: 0, gain: 0.6949, hz: 523.25 },
          { fromS: 38.815042, lengthS: 1.8, attackS: 0, gain: 0.6274, hz: 659.26 },
        ],
      },
      horn: {
        channels: 1,
        pan: 0.1,
        takes: [
          { fromS: 40.645042, lengthS: 0.608, attackS: 0.008, gain: 0.6961, hz: 165.96 },
          { fromS: 41.283042, lengthS: 0.604, attackS: 0.004, gain: 0.646, hz: 209.1 },
          { fromS: 41.917042, lengthS: 0.615812, attackS: 0.01581, gain: 0.6075, hz: 261.63 },
          { fromS: 42.562854, lengthS: 0.617125, attackS: 0.01713, gain: 0.5677, hz: 331.92 },
          { fromS: 43.209979, lengthS: 0.614563, attackS: 0.01456, gain: 0.6295, hz: 375.16 },
          { fromS: 43.854542, lengthS: 0.613479, attackS: 0.01348, gain: 0.5629, hz: 417.47 },
          { fromS: 44.498021, lengthS: 0.618208, attackS: 0.01821, gain: 0.4655, hz: 524.16 },
          { fromS: 45.146229, lengthS: 0.613313, attackS: 0.01331, gain: 0.3527, hz: 587.33 },
        ],
      },
    },
  },
  cumbia: {
    file: 'cumbia-d0d99153.webm',
    sounds: {
      crash: {
        channels: 2,
        takes: [
          { fromS: 0.03, lengthS: 2, attackS: 0, gain: 1.4976 },
          { fromS: 2.06, lengthS: 2, attackS: 0, gain: 1.5591 },
        ],
      },
      swell: {
        channels: 2,
        takes: [{ fromS: 4.09, lengthS: 2.240979, attackS: 2.21098, gain: 1.6878 }],
      },
      highConga: {
        channels: 1,
        pan: 0.25,
        takes: [
          { fromS: 6.360979, lengthS: 0.402, attackS: 0.002, gain: 1.9559 },
          { fromS: 6.792979, lengthS: 0.402, attackS: 0.002, gain: 1.9549 },
          { fromS: 7.224979, lengthS: 0.402, attackS: 0.002, gain: 1.6553 },
          { fromS: 7.656979, lengthS: 0.402, attackS: 0.002, gain: 1.6971, isSoft: true },
          { fromS: 8.088979, lengthS: 0.402, attackS: 0.002, gain: 1.6001, isSoft: true },
        ],
      },
      lowConga: {
        channels: 1,
        pan: 0.05,
        takes: [
          { fromS: 8.520979, lengthS: 0.452, attackS: 0.002, gain: 1.9798 },
          { fromS: 9.002979, lengthS: 0.452, attackS: 0.002, gain: 1.9928 },
          { fromS: 9.484979, lengthS: 0.452, attackS: 0.002, gain: 2.2301 },
          { fromS: 9.966979, lengthS: 0.452, attackS: 0.002, gain: 2.4167, isSoft: true },
          { fromS: 10.448979, lengthS: 0.452, attackS: 0.002, gain: 2.9956, isSoft: true },
        ],
      },
      shaker: {
        channels: 1,
        pan: -0.25,
        takes: [
          { fromS: 10.930979, lengthS: 0.167333, attackS: 0.00733, gain: 1.5718 },
          { fromS: 11.128312, lengthS: 0.165333, attackS: 0.00533, gain: 1.7276 },
          { fromS: 11.323646, lengthS: 0.170833, attackS: 0.01083, gain: 1.7678 },
          { fromS: 11.524479, lengthS: 0.2, attackS: 0.04, gain: 1.684, isSoft: true },
          { fromS: 11.754479, lengthS: 0.192, attackS: 0.032, gain: 1.62, isSoft: true },
          { fromS: 11.976479, lengthS: 0.196, attackS: 0.036, gain: 1.547, isSoft: true },
        ],
      },
      clave: {
        channels: 1,
        pan: -0.3,
        takes: [
          { fromS: 12.202479, lengthS: 0.255, attackS: 0.005, gain: 1.8691 },
          { fromS: 12.487479, lengthS: 0.255, attackS: 0.005, gain: 1.9264 },
          { fromS: 12.772479, lengthS: 0.255, attackS: 0.005, gain: 1.88 },
        ],
      },
      cowbell: {
        channels: 1,
        pan: 0.35,
        takes: [
          { fromS: 13.057479, lengthS: 0.406458, attackS: 0.00646, gain: 0.951 },
          { fromS: 13.493937, lengthS: 0.406521, attackS: 0.00652, gain: 0.9524 },
          { fromS: 13.930458, lengthS: 0.405, attackS: 0.005, gain: 0.9688 },
          { fromS: 14.365458, lengthS: 0.405, attackS: 0.005, gain: 1.0766, isSoft: true },
          { fromS: 14.800458, lengthS: 0.405, attackS: 0.005, gain: 0.7357, isSoft: true },
        ],
      },
      scrape: {
        channels: 1,
        pan: -0.3,
        takes: [
          { fromS: 15.235458, lengthS: 0.405125, attackS: 0.00513, gain: 0.5627 },
          { fromS: 15.670583, lengthS: 0.405313, attackS: 0.00531, gain: 0.5719 },
          { fromS: 16.105896, lengthS: 0.4055, attackS: 0.0055, gain: 0.6068 },
          { fromS: 16.541396, lengthS: 0.405667, attackS: 0.00567, gain: 0.5837 },
        ],
      },
      tick: {
        channels: 1,
        pan: -0.3,
        takes: [
          { fromS: 16.977062, lengthS: 0.240854, attackS: 0.02085, gain: 1.0301 },
          { fromS: 17.247917, lengthS: 0.24725, attackS: 0.02725, gain: 1.0139 },
          { fromS: 17.525167, lengthS: 0.258771, attackS: 0.03877, gain: 1.0596 },
          { fromS: 17.813938, lengthS: 0.269062, attackS: 0.04906, gain: 1.3208, isSoft: true },
          { fromS: 18.113, lengthS: 0.268333, attackS: 0.04833, gain: 1.3163, isSoft: true },
          { fromS: 18.411333, lengthS: 0.226625, attackS: 0.00662, gain: 1.5341, isSoft: true },
        ],
      },
      tambora: {
        channels: 1,
        takes: [
          { fromS: 18.667958, lengthS: 0.5, attackS: 0, gain: 1.4568 },
          { fromS: 19.197958, lengthS: 0.5, attackS: 0, gain: 1.4569 },
          { fromS: 19.727958, lengthS: 0.5, attackS: 0, gain: 1.4524 },
          { fromS: 20.257958, lengthS: 0.502, attackS: 0.002, gain: 1.4552 },
          { fromS: 20.789958, lengthS: 0.502, attackS: 0.002, gain: 1.4508 },
          { fromS: 21.321958, lengthS: 0.502, attackS: 0.002, gain: 1.4457 },
        ],
      },
      round: {
        channels: 1,
        takes: [
          { fromS: 21.853958, lengthS: 1.602, attackS: 0.002, gain: 0.9684, hz: 48.75 },
          { fromS: 23.485958, lengthS: 1.6, attackS: 0, gain: 1.0342, hz: 48.75 },
          { fromS: 25.115958, lengthS: 1.602, attackS: 0.002, gain: 1.193, hz: 58.07 },
          { fromS: 26.747958, lengthS: 1.604, attackS: 0.004, gain: 1.2694, hz: 57.97 },
          { fromS: 28.381958, lengthS: 1.602, attackS: 0.002, gain: 1.1409, hz: 82.26 },
          { fromS: 30.013958, lengthS: 1.6, attackS: 0, gain: 1.2372, hz: 82.41 },
          { fromS: 31.643958, lengthS: 1.602, attackS: 0.002, gain: 1.0221, hz: 98.17 },
          { fromS: 33.275958, lengthS: 1.6, attackS: 0, gain: 0.9818, hz: 116.54 },
        ],
      },
      stab: {
        channels: 1,
        pan: 0.2,
        takes: [
          { fromS: 34.905958, lengthS: 1.2, attackS: 0, gain: 0.9674, hz: 207.65 },
          { fromS: 36.135958, lengthS: 1.2, attackS: 0, gain: 0.8477, hz: 261.63 },
          { fromS: 37.365958, lengthS: 1.2, attackS: 0, gain: 0.7735, hz: 329.63 },
          { fromS: 38.595958, lengthS: 1.2, attackS: 0, gain: 0.7158, hz: 415.3 },
          { fromS: 39.825958, lengthS: 1.202, attackS: 0.002, gain: 0.5935, hz: 523.25 },
          { fromS: 41.057958, lengthS: 1.2, attackS: 0, gain: 0.5198, hz: 659.26 },
        ],
      },
      reed: {
        channels: 1,
        pan: -0.1,
        takes: [
          { fromS: 42.287958, lengthS: 0.7, attackS: 0, gain: 1.1731, hz: 342.63 },
          { fromS: 43.017958, lengthS: 0.726, attackS: 0.026, gain: 1.7919, hz: 438.48 },
          { fromS: 43.773958, lengthS: 0.7, attackS: 0, gain: 1.606, hz: 438.48 },
          { fromS: 44.503958, lengthS: 0.748, attackS: 0.048, gain: 1.5098, hz: 520.54 },
          { fromS: 45.281958, lengthS: 0.738, attackS: 0.038, gain: 1.3947, hz: 521.44 },
          { fromS: 46.049958, lengthS: 0.736, attackS: 0.036, gain: 1.2838, hz: 698.46 },
          { fromS: 46.815958, lengthS: 0.736, attackS: 0.036, gain: 1.0683, hz: 697.25 },
          { fromS: 47.581958, lengthS: 0.73, attackS: 0.03, gain: 1.0414, hz: 881.53 },
          { fromS: 48.341958, lengthS: 0.732, attackS: 0.032, gain: 1.0697, hz: 1050.14 },
          { fromS: 49.103958, lengthS: 0.728, attackS: 0.028, gain: 0.8347, hz: 1394.49 },
        ],
      },
    },
  },
  hipHop: {
    file: 'hipHop-a214b28d.webm',
    sounds: {
      crash: {
        channels: 2,
        takes: [
          { fromS: 0.03, lengthS: 2, attackS: 0, gain: 1.503 },
          { fromS: 2.06, lengthS: 2, attackS: 0, gain: 1.5647 },
        ],
      },
      swell: {
        channels: 2,
        takes: [{ fromS: 4.09, lengthS: 2.240979, attackS: 2.21098, gain: 1.6878 }],
      },
      highConga: {
        channels: 1,
        pan: 0.25,
        takes: [
          { fromS: 6.360979, lengthS: 0.402, attackS: 0.002, gain: 1.9767 },
          { fromS: 6.792979, lengthS: 0.402, attackS: 0.002, gain: 1.977 },
          { fromS: 7.224979, lengthS: 0.402, attackS: 0.002, gain: 1.6598 },
          { fromS: 7.656979, lengthS: 0.402, attackS: 0.002, gain: 1.7236, isSoft: true },
          { fromS: 8.088979, lengthS: 0.402, attackS: 0.002, gain: 1.6128, isSoft: true },
        ],
      },
      lowConga: {
        channels: 1,
        pan: 0.05,
        takes: [
          { fromS: 8.520979, lengthS: 0.452, attackS: 0.002, gain: 1.9865 },
          { fromS: 9.002979, lengthS: 0.452, attackS: 0.002, gain: 1.9962 },
          { fromS: 9.484979, lengthS: 0.452, attackS: 0.002, gain: 2.2302 },
          { fromS: 9.966979, lengthS: 0.452, attackS: 0.002, gain: 2.4249, isSoft: true },
          { fromS: 10.448979, lengthS: 0.452, attackS: 0.002, gain: 3.0002, isSoft: true },
        ],
      },
      tambourine: {
        channels: 1,
        pan: 0.3,
        takes: [
          { fromS: 10.930979, lengthS: 0.305521, attackS: 0.00552, gain: 1.248 },
          { fromS: 11.2665, lengthS: 0.305625, attackS: 0.00563, gain: 1.2472 },
          { fromS: 11.602125, lengthS: 0.30575, attackS: 0.00575, gain: 1.1626 },
          { fromS: 11.937875, lengthS: 0.307104, attackS: 0.0071, gain: 0.9375, isSoft: true },
          { fromS: 12.274979, lengthS: 0.307479, attackS: 0.00748, gain: 0.9735, isSoft: true },
        ],
      },
      shaker: {
        channels: 1,
        pan: -0.25,
        takes: [
          { fromS: 12.612458, lengthS: 0.167333, attackS: 0.00733, gain: 1.575 },
          { fromS: 12.809792, lengthS: 0.165333, attackS: 0.00533, gain: 1.7316 },
          { fromS: 13.005125, lengthS: 0.170833, attackS: 0.01083, gain: 1.7711 },
          { fromS: 13.205958, lengthS: 0.2, attackS: 0.04, gain: 1.6824, isSoft: true },
          { fromS: 13.435958, lengthS: 0.192, attackS: 0.032, gain: 1.6219, isSoft: true },
          { fromS: 13.657958, lengthS: 0.196, attackS: 0.036, gain: 1.5421, isSoft: true },
        ],
      },
      rim: {
        channels: 1,
        takes: [
          { fromS: 13.883958, lengthS: 0.35, attackS: 0, gain: 1.687 },
          { fromS: 14.263958, lengthS: 0.35, attackS: 0, gain: 1.6667 },
          { fromS: 14.643958, lengthS: 0.352, attackS: 0.002, gain: 1.6575 },
          { fromS: 15.025958, lengthS: 0.35, attackS: 0, gain: 1.5368 },
        ],
      },
      deepKick: {
        channels: 1,
        takes: [
          { fromS: 15.405958, lengthS: 0.452, attackS: 0.002, gain: 1.8405 },
          { fromS: 15.887958, lengthS: 0.452, attackS: 0.002, gain: 1.7903 },
          { fromS: 16.369958, lengthS: 0.452, attackS: 0.002, gain: 1.7924 },
          { fromS: 16.851958, lengthS: 0.452, attackS: 0.002, gain: 1.8091 },
          { fromS: 17.333958, lengthS: 0.454, attackS: 0.004, gain: 3.3018, isSoft: true },
          { fromS: 17.817958, lengthS: 0.452, attackS: 0.002, gain: 3.3953, isSoft: true },
        ],
      },
      rockSnare: {
        channels: 2,
        takes: [
          { fromS: 18.299958, lengthS: 0.45, attackS: 0, gain: 1.5144 },
          { fromS: 18.779958, lengthS: 0.45, attackS: 0, gain: 1.4622 },
          { fromS: 19.259958, lengthS: 0.45, attackS: 0, gain: 1.5136 },
          { fromS: 19.739958, lengthS: 0.45, attackS: 0, gain: 1.973, isSoft: true },
          { fromS: 20.219958, lengthS: 0.45, attackS: 0, gain: 1.909, isSoft: true },
          { fromS: 20.699958, lengthS: 0.45, attackS: 0, gain: 1.9538, isSoft: true },
        ],
      },
      hat: {
        channels: 1,
        takes: [
          { fromS: 21.179958, lengthS: 0.25, attackS: 0, gain: 0.4541 },
          { fromS: 21.459958, lengthS: 0.25, attackS: 0, gain: 0.3798 },
          { fromS: 21.739958, lengthS: 0.25, attackS: 0, gain: 0.4133 },
          { fromS: 22.019958, lengthS: 0.25, attackS: 0, gain: 0.483 },
          { fromS: 22.299958, lengthS: 0.25, attackS: 0, gain: 0.435, isSoft: true },
          { fromS: 22.579958, lengthS: 0.25, attackS: 0, gain: 0.4792, isSoft: true },
          { fromS: 22.859958, lengthS: 0.25, attackS: 0, gain: 0.5331, isSoft: true },
        ],
      },
      upright: {
        channels: 1,
        takes: [
          { fromS: 23.139958, lengthS: 1.502, attackS: 0.002, gain: 0.9798, hz: 38.29 },
          { fromS: 24.671958, lengthS: 1.503604, attackS: 0.0036, gain: 0.8557, hz: 46.09 },
          { fromS: 26.205562, lengthS: 1.502, attackS: 0.002, gain: 0.814, hz: 54.71 },
          { fromS: 27.737562, lengthS: 1.503104, attackS: 0.0031, gain: 0.5948, hz: 64.73 },
          { fromS: 29.270667, lengthS: 1.503146, attackS: 0.00315, gain: 0.8137, hz: 78.05 },
          { fromS: 30.803812, lengthS: 1.503125, attackS: 0.00313, gain: 1.3237, hz: 92.5 },
          { fromS: 32.336937, lengthS: 1.503292, attackS: 0.00329, gain: 0.7709, hz: 109.81 },
        ],
      },
      keys: {
        channels: 1,
        pan: -0.15,
        takes: [
          { fromS: 33.870229, lengthS: 2.2, attackS: 0, gain: 1.0848, hz: 261.63 },
          { fromS: 36.100229, lengthS: 2.2, attackS: 0, gain: 0.9558, hz: 329.63 },
          { fromS: 38.330229, lengthS: 2.2, attackS: 0, gain: 0.8465, hz: 415.3 },
          { fromS: 40.560229, lengthS: 2.2, attackS: 0, gain: 0.6914, hz: 523.25 },
          { fromS: 42.790229, lengthS: 2.2, attackS: 0, gain: 0.6635, hz: 659.26 },
        ],
      },
      bell: {
        channels: 1,
        pan: 0.2,
        takes: [
          { fromS: 45.020229, lengthS: 1.508, attackS: 0.008, gain: 0.3519, hz: 587.33 },
          { fromS: 46.558229, lengthS: 1.506104, attackS: 0.0061, gain: 0.2882, hz: 698.46 },
          { fromS: 48.094333, lengthS: 1.505, attackS: 0.005, gain: 0.2493, hz: 880 },
          { fromS: 49.629333, lengthS: 1.505, attackS: 0.005, gain: 0.2382, hz: 1046.5 },
          { fromS: 51.164333, lengthS: 1.505, attackS: 0.005, gain: 0.2277, hz: 1318.51 },
        ],
      },
    },
  },
  house: {
    file: 'house-e0713960.webm',
    sounds: {
      crash: {
        channels: 2,
        takes: [
          { fromS: 0.03, lengthS: 2, attackS: 0, gain: 1.5004 },
          { fromS: 2.06, lengthS: 2, attackS: 0, gain: 1.5621 },
        ],
      },
      swell: {
        channels: 2,
        takes: [{ fromS: 4.09, lengthS: 2.240979, attackS: 2.21098, gain: 1.6878 }],
      },
      highConga: {
        channels: 1,
        pan: 0.25,
        takes: [
          { fromS: 6.360979, lengthS: 0.402, attackS: 0.002, gain: 1.9661 },
          { fromS: 6.792979, lengthS: 0.402, attackS: 0.002, gain: 1.9658 },
          { fromS: 7.224979, lengthS: 0.402, attackS: 0.002, gain: 1.6574 },
          { fromS: 7.656979, lengthS: 0.402, attackS: 0.002, gain: 1.7103, isSoft: true },
          { fromS: 8.088979, lengthS: 0.402, attackS: 0.002, gain: 1.6063, isSoft: true },
        ],
      },
      lowConga: {
        channels: 1,
        pan: 0.05,
        takes: [
          { fromS: 8.520979, lengthS: 0.452, attackS: 0.002, gain: 1.9834 },
          { fromS: 9.002979, lengthS: 0.452, attackS: 0.002, gain: 1.9947 },
          { fromS: 9.484979, lengthS: 0.452, attackS: 0.002, gain: 2.2304 },
          { fromS: 9.966979, lengthS: 0.452, attackS: 0.002, gain: 2.421, isSoft: true },
          { fromS: 10.448979, lengthS: 0.452, attackS: 0.002, gain: 2.9982, isSoft: true },
        ],
      },
      tambourine: {
        channels: 1,
        pan: 0.3,
        takes: [
          { fromS: 10.930979, lengthS: 0.305521, attackS: 0.00552, gain: 1.2468 },
          { fromS: 11.2665, lengthS: 0.305625, attackS: 0.00563, gain: 1.2464 },
          { fromS: 11.602125, lengthS: 0.30575, attackS: 0.00575, gain: 1.1614 },
          { fromS: 11.937875, lengthS: 0.307104, attackS: 0.0071, gain: 0.9366, isSoft: true },
          { fromS: 12.274979, lengthS: 0.307479, attackS: 0.00748, gain: 0.9722, isSoft: true },
        ],
      },
      clave: {
        channels: 1,
        pan: -0.3,
        takes: [
          { fromS: 12.612458, lengthS: 0.255, attackS: 0.005, gain: 1.8718 },
          { fromS: 12.897458, lengthS: 0.255, attackS: 0.005, gain: 1.9287 },
          { fromS: 13.182458, lengthS: 0.255, attackS: 0.005, gain: 1.8832 },
        ],
      },
      shaker: {
        channels: 1,
        pan: -0.25,
        takes: [
          { fromS: 13.467458, lengthS: 0.167333, attackS: 0.00733, gain: 1.5736 },
          { fromS: 13.664792, lengthS: 0.165333, attackS: 0.00533, gain: 1.7298 },
          { fromS: 13.860125, lengthS: 0.170833, attackS: 0.01083, gain: 1.7697 },
          { fromS: 14.060958, lengthS: 0.2, attackS: 0.04, gain: 1.6833, isSoft: true },
          { fromS: 14.290958, lengthS: 0.192, attackS: 0.032, gain: 1.621, isSoft: true },
          { fromS: 14.512958, lengthS: 0.196, attackS: 0.036, gain: 1.5446, isSoft: true },
        ],
      },
      clap: {
        channels: 2,
        takes: [
          { fromS: 14.738958, lengthS: 0.452, attackS: 0.002, gain: 1.7096 },
          { fromS: 15.220958, lengthS: 0.452, attackS: 0.002, gain: 1.7663 },
          { fromS: 15.702958, lengthS: 0.452, attackS: 0.002, gain: 1.6949 },
          { fromS: 16.184958, lengthS: 0.456, attackS: 0.006, gain: 1.7913, isSoft: true },
          { fromS: 16.670958, lengthS: 0.452, attackS: 0.002, gain: 1.7567, isSoft: true },
          { fromS: 17.152958, lengthS: 0.456, attackS: 0.006, gain: 1.7626, isSoft: true },
        ],
      },
      hat: {
        channels: 2,
        takes: [
          { fromS: 17.638958, lengthS: 0.22, attackS: 0, gain: 0.5278 },
          { fromS: 17.888958, lengthS: 0.222, attackS: 0.002, gain: 0.655 },
          { fromS: 18.140958, lengthS: 0.22, attackS: 0, gain: 0.5295 },
          { fromS: 18.390958, lengthS: 0.222, attackS: 0.002, gain: 0.5793 },
          { fromS: 18.642958, lengthS: 0.22, attackS: 0, gain: 0.7454, isSoft: true },
          { fromS: 18.892958, lengthS: 0.22, attackS: 0, gain: 0.7001, isSoft: true },
          { fromS: 19.142958, lengthS: 0.22, attackS: 0, gain: 0.859, isSoft: true },
        ],
      },
      openHat: {
        channels: 2,
        takes: [
          { fromS: 19.392958, lengthS: 0.352, attackS: 0.002, gain: 0.957 },
          { fromS: 19.774958, lengthS: 0.352, attackS: 0.002, gain: 0.709 },
          { fromS: 20.156958, lengthS: 0.352, attackS: 0.002, gain: 0.9108 },
          { fromS: 20.538958, lengthS: 0.352, attackS: 0.002, gain: 0.9355 },
          { fromS: 20.920958, lengthS: 0.352, attackS: 0.002, gain: 0.9476 },
        ],
      },
      stab: {
        channels: 1,
        takes: [
          { fromS: 21.302958, lengthS: 1.8, attackS: 0, gain: 0.6632, hz: 207.65 },
          { fromS: 23.132958, lengthS: 1.8, attackS: 0, gain: 0.6036, hz: 261.63 },
          { fromS: 24.962958, lengthS: 1.8, attackS: 0, gain: 0.5506, hz: 329.63 },
          { fromS: 26.792958, lengthS: 1.8, attackS: 0, gain: 0.5148, hz: 415.3 },
          { fromS: 28.622958, lengthS: 1.802, attackS: 0.002, gain: 0.4329, hz: 523.25 },
          { fromS: 30.454958, lengthS: 1.8, attackS: 0, gain: 0.3843, hz: 659.26 },
          { fromS: 32.284958, lengthS: 1.8, attackS: 0, gain: 0.3294, hz: 830.61 },
          { fromS: 34.114958, lengthS: 1.8, attackS: 0, gain: 0.2695, hz: 1046.5 },
        ],
      },
    },
  },
  urban: {
    file: 'urban-f858df43.webm',
    sounds: {
      crash: {
        channels: 2,
        takes: [
          { fromS: 0.03, lengthS: 2, attackS: 0, gain: 1.503 },
          { fromS: 2.06, lengthS: 2, attackS: 0, gain: 1.5647 },
        ],
      },
      swell: {
        channels: 2,
        takes: [{ fromS: 4.09, lengthS: 2.240979, attackS: 2.21098, gain: 1.6878 }],
      },
      highConga: {
        channels: 1,
        pan: 0.25,
        takes: [
          { fromS: 6.360979, lengthS: 0.402, attackS: 0.002, gain: 1.9764 },
          { fromS: 6.792979, lengthS: 0.402, attackS: 0.002, gain: 1.9767 },
          { fromS: 7.224979, lengthS: 0.402, attackS: 0.002, gain: 1.6596 },
          { fromS: 7.656979, lengthS: 0.402, attackS: 0.002, gain: 1.7235, isSoft: true },
          { fromS: 8.088979, lengthS: 0.402, attackS: 0.002, gain: 1.6126, isSoft: true },
        ],
      },
      lowConga: {
        channels: 1,
        pan: 0.05,
        takes: [
          { fromS: 8.520979, lengthS: 0.452, attackS: 0.002, gain: 1.9867 },
          { fromS: 9.002979, lengthS: 0.452, attackS: 0.002, gain: 1.9963 },
          { fromS: 9.484979, lengthS: 0.452, attackS: 0.002, gain: 2.2303 },
          { fromS: 9.966979, lengthS: 0.452, attackS: 0.002, gain: 2.425, isSoft: true },
          { fromS: 10.448979, lengthS: 0.452, attackS: 0.002, gain: 3.0003, isSoft: true },
        ],
      },
      tambourine: {
        channels: 1,
        pan: 0.3,
        takes: [
          { fromS: 10.930979, lengthS: 0.305521, attackS: 0.00552, gain: 1.248 },
          { fromS: 11.2665, lengthS: 0.305625, attackS: 0.00563, gain: 1.2472 },
          { fromS: 11.602125, lengthS: 0.30575, attackS: 0.00575, gain: 1.1626 },
          { fromS: 11.937875, lengthS: 0.307104, attackS: 0.0071, gain: 0.9376, isSoft: true },
          { fromS: 12.274979, lengthS: 0.307479, attackS: 0.00748, gain: 0.9735, isSoft: true },
        ],
      },
      clave: {
        channels: 1,
        pan: -0.3,
        takes: [
          { fromS: 12.612458, lengthS: 0.255, attackS: 0.005, gain: 1.8741 },
          { fromS: 12.897458, lengthS: 0.255, attackS: 0.005, gain: 1.9307 },
          { fromS: 13.182458, lengthS: 0.255, attackS: 0.005, gain: 1.8858 },
        ],
      },
      shaker: {
        channels: 1,
        pan: -0.25,
        takes: [
          { fromS: 13.467458, lengthS: 0.167333, attackS: 0.00733, gain: 1.5584 },
          { fromS: 13.664792, lengthS: 0.165313, attackS: 0.00531, gain: 1.7053 },
          { fromS: 13.860104, lengthS: 0.17075, attackS: 0.01075, gain: 1.6136 },
          { fromS: 14.060854, lengthS: 0.172979, attackS: 0.01298, gain: 1.6823 },
          { fromS: 14.263833, lengthS: 0.2, attackS: 0.04, gain: 1.6697, isSoft: true },
          { fromS: 14.493833, lengthS: 0.186, attackS: 0.026, gain: 1.6562, isSoft: true },
          { fromS: 14.709833, lengthS: 0.196, attackS: 0.036, gain: 1.558, isSoft: true },
          { fromS: 14.935833, lengthS: 0.198, attackS: 0.038, gain: 2.0429, isSoft: true },
        ],
      },
      rim: {
        channels: 1,
        takes: [
          { fromS: 15.163833, lengthS: 0.35, attackS: 0, gain: 1.687 },
          { fromS: 15.543833, lengthS: 0.35, attackS: 0, gain: 1.6667 },
          { fromS: 15.923833, lengthS: 0.352, attackS: 0.002, gain: 1.6576 },
          { fromS: 16.305833, lengthS: 0.35, attackS: 0, gain: 1.5368 },
        ],
      },
      tightSnare: {
        channels: 2,
        takes: [
          { fromS: 16.685833, lengthS: 0.24, attackS: 0, gain: 1.7556 },
          { fromS: 16.955833, lengthS: 0.24, attackS: 0, gain: 1.7495 },
          { fromS: 17.225833, lengthS: 0.24, attackS: 0, gain: 1.7496 },
          { fromS: 17.495833, lengthS: 0.24, attackS: 0, gain: 1.7565 },
          { fromS: 17.765833, lengthS: 0.242, attackS: 0.002, gain: 1.9356, isSoft: true },
          { fromS: 18.037833, lengthS: 0.242, attackS: 0.002, gain: 1.8266, isSoft: true },
          { fromS: 18.309833, lengthS: 0.242, attackS: 0.002, gain: 2.1808, isSoft: true },
        ],
      },
      pluck: {
        channels: 1,
        pan: -0.15,
        takes: [
          { fromS: 18.581833, lengthS: 0.807625, attackS: 0.00762, gain: 0.8469, hz: 208.01 },
          { fromS: 19.419458, lengthS: 0.806729, attackS: 0.00673, gain: 0.8547, hz: 262.08 },
          { fromS: 20.256187, lengthS: 0.805667, attackS: 0.00567, gain: 0.7712, hz: 330.2 },
          { fromS: 21.091854, lengthS: 0.8055, attackS: 0.0055, gain: 0.6964, hz: 416.02 },
          { fromS: 21.927354, lengthS: 0.804, attackS: 0.004, gain: 0.5807, hz: 524.16 },
          { fromS: 22.761354, lengthS: 0.804, attackS: 0.004, gain: 0.5169, hz: 660.4 },
        ],
      },
      mallet: {
        channels: 1,
        pan: 0.2,
        takes: [
          { fromS: 23.595354, lengthS: 0.805, attackS: 0.005, gain: 1.0648, hz: 278.63 },
          { fromS: 24.430354, lengthS: 0.808, attackS: 0.008, gain: 1.0384, hz: 352.27 },
          { fromS: 25.268354, lengthS: 0.808, attackS: 0.008, gain: 1.0717, hz: 522.35 },
          { fromS: 26.106354, lengthS: 0.805, attackS: 0.005, gain: 0.9921, hz: 699.67 },
          { fromS: 26.941354, lengthS: 0.806521, attackS: 0.00652, gain: 0.5285, hz: 1044.69 },
        ],
      },
    },
  },
};
