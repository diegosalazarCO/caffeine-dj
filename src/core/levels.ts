// How loud our own band plays.
import type { Instrument } from './dsp/kit.ts';

/** How loud each instrument is in its groove. */
export const LEVELS: Readonly<Record<Instrument, number>> = {
  ...{ kick: 0.6, snare: 0.62, hat: 0.75, openHat: 0.55, crash: 0.45, growl: 0.32 },
  ...{ rockKick: 0.62, rockSnare: 0.6, rockHat: 0.56, highTom: 0.42, lowTom: 0.45, picked: 0.4 },
  ...{ softKick: 0.5, ride: 0.95, pedalHat: 0.7, brush: 0.42, rim: 0.3, upright: 0.5 },
  ...{ deepKick: 0.56, tightSnare: 0.62, shaker: 0.34, sub: 0.27 },
  ...{ clubKick: 0.54, clap: 0.62, synth: 0.6 },
  ...{ scrape: 0.9, tick: 0.42, highConga: 0.32, lowConga: 0.38, tambora: 0.5, cowbell: 0.36 },
  round: 0.58,
  // Worked out, not heard yet: under the groove of their genre, chords lie 8 LU, tunes 6 and percussion 11.
  ...{ chug: 0.8, strum: 0.38, keys: 0.5, stab: 0.7, pluck: 0.65 },
  ...{ twang: 0.36, bell: 1, mallet: 1, horn: 0.65, reed: 0.5 },
  ...{ clave: 0.5, tambourine: 0.65, swell: 0.45 },
};
export const SOFT = 0.3;

/**
 * What a loudness meter hears of each computed voice at gain 1, made at 48 kHz: the energy of the whole sound on both sides,
 * in dB, and the time in which half of it is over. To work it out would cost a phone a second at every start.
 */
export const ENERGY: Readonly<Record<Instrument, readonly [db: number, halfS: number]>> = {
  kick: [-13.3, 0.032],
  snare: [-15.6, 0.021],
  hat: [-31, 0.006],
  openHat: [-24.3, 0.031],
  crash: [-13.6, 0.145],
  rockKick: [-13.6, 0.033],
  rockSnare: [-13.5, 0.031],
  rockHat: [-23.7, 0.014],
  highTom: [-10.5, 0.06],
  lowTom: [-10.3, 0.072],
  softKick: [-18.3, 0.03],
  ride: [-23.7, 0.035],
  pedalHat: [-29, 0.005],
  brush: [-16.6, 0.028],
  rim: [-16.2, 0.017],
  deepKick: [-12.3, 0.044],
  tightSnare: [-16.7, 0.015],
  shaker: [-17.6, 0.021],
  clubKick: [-12.1, 0.041],
  clap: [-19.2, 0.026],
  scrape: [-25.9, 0.096],
  tick: [-22, 0.006],
  highConga: [-13.5, 0.029],
  lowConga: [-12.1, 0.041],
  tambora: [-12.1, 0.05],
  cowbell: [-21, 0.021],
  growl: [-2.9, 1.212],
  picked: [-8.5, 0.418],
  upright: [-13.4, 0.147],
  round: [-11.7, 0.212],
  sub: [-5.8, 0.43],
  synth: [-6.5, 1.199],
  chug: [-20.3, 0.036],
  strum: [-9.7, 0.512],
  twang: [-8, 0.354],
  keys: [-11.5, 0.263],
  stab: [-14.3, 0.165],
  pluck: [-15.7, 0.055],
  bell: [-13.8, 0.14],
  mallet: [-16.9, 0.051],
  horn: [-17.3, 0.149],
  reed: [-11.5, 0.219],
  clave: [-21.3, 0.006],
  tambourine: [-19.5, 0.017],
  swell: [-7.5, 2.258],
};
