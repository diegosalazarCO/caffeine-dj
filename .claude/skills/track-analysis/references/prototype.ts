import { execFileSync } from 'node:child_process';
export const RATE = 22050;
export function decode(file: string): Float32Array {
  const b = execFileSync(
    'ffmpeg',
    [
      '-v',
      'error',
      '-i',
      file,
      '-map',
      '0:a:0',
      '-ac',
      '1',
      '-ar',
      String(RATE),
      '-f',
      'f32le',
      '-',
    ],
    { maxBuffer: 1 << 30 },
  );
  return new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length));
}
function fft(re: Float64Array, im: Float64Array) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      [re[i], re[j]] = [re[j]!, re[i]!];
      [im[i], im[j]] = [im[j]!, im[i]!];
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const a = (-2 * Math.PI) / len,
      wr = Math.cos(a),
      wi = Math.sin(a);
    for (let i = 0; i < n; i += len) {
      let cr = 1,
        ci = 0;
      for (let k = 0; k < len / 2; k++) {
        const p = i + k,
          q = p + len / 2;
        const tr = re[q]! * cr - im[q]! * ci,
          ti = re[q]! * ci + im[q]! * cr;
        re[q] = re[p]! - tr;
        im[q] = im[p]! - ti;
        re[p]! += tr;
        im[p]! += ti;
        const t = cr * wr - ci * wi;
        ci = cr * wi + ci * wr;
        cr = t;
      }
    }
  }
}
function stft(x: Float32Array, N: number, hop: number, f: (mag: Float64Array, i: number) => void) {
  const w = Float64Array.from({ length: N }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / N));
  const re = new Float64Array(N),
    im = new Float64Array(N),
    m = new Float64Array(N / 2);
  const n = Math.floor((x.length - N) / hop) + 1;
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < N; j++) {
      re[j] = x[i * hop + j]! * w[j]!;
      im[j] = 0;
    }
    fft(re, im);
    for (let k = 0; k < N / 2; k++) m[k] = Math.hypot(re[k]!, im[k]!);
    f(m, i);
  }
  return n;
}
const HOP = 128,
  N = 1024,
  FPS = RATE / HOP;
export function analyse(x: Float32Array) {
  const flux: number[] = [],
    low: number[] = [],
    energy: number[] = [];
  let prev = new Float64Array(N / 2);
  stft(x, N, HOP, (m) => {
    let s = 0,
      l = 0,
      e = 0;
    for (let k = 1; k < N / 2; k++) {
      const v = Math.log1p(20 * m[k]!);
      const d = v - prev[k]!;
      if (d > 0) {
        s += d;
        if (k < 8) l += d;
      }
      prev[k] = v;
      e += m[k]! ** 2;
    }
    flux.push(s);
    low.push(l);
    energy.push(e);
  });
  // remove slow trend
  const W = Math.round(FPS * 0.4);
  const env = new Float64Array(flux.length);
  let acc = 0;
  for (let i = 0; i < flux.length + W; i++) {
    if (i < flux.length) acc += flux[i]!;
    if (i >= 2 * W) acc -= flux[i - 2 * W]!;
    const c = i - W;
    if (c >= 0 && c < flux.length) env[c] = Math.max(0, flux[c]! - acc / Math.min(2 * W, i + 1));
  }
  // tempo: autocorrelation at beat, 2 beats, 4 beats, weighted toward dance tempi
  const ac = (lag: number) => {
    const a = Math.floor(lag),
      fr = lag - a;
    let s = 0;
    for (let i = 0; i + a + 1 < env.length; i += 2)
      s += env[i]! * (env[i + a]! * (1 - fr) + env[i + a + 1]! * fr);
    return s / (env.length - a);
  };
  const scores: [number, number][] = [];
  for (let bpm = 70; bpm <= 190; bpm += 0.5) {
    const lag = (FPS * 60) / bpm;
    const prior = Math.exp(-0.5 * (Math.log2(bpm / 122) / 0.55) ** 2);
    scores.push([bpm, (ac(lag) + ac(2 * lag) + ac(4 * lag)) * prior]);
  }
  scores.sort((a, b) => b[1] - a[1]);
  const coarse = scores[0]![0];
  // fine: Fourier coefficient of the onset curve at the beat frequency, over the whole track
  const coef = (bpm: number, from = 0, to = env.length, h = 1) => {
    const w = ((2 * Math.PI * bpm) / 60 / FPS) * h;
    let c = 0,
      s = 0,
      t = 0;
    for (let i = from; i < to; i++) {
      c += env[i]! * Math.cos(w * i);
      s += env[i]! * Math.sin(w * i);
      t += env[i]!;
    }
    return { mag: Math.hypot(c, s) / (t || 1), ph: Math.atan2(s, c) };
  };
  const power = (b: number) =>
    coef(b).mag + coef(b, 0, env.length, 2).mag + coef(b, 0, env.length, 4).mag;
  let best = coarse,
    bs = 0;
  for (let b = coarse * 0.985; b <= coarse * 1.015; b += 0.05) {
    const p = power(b);
    if (p > bs) {
      bs = p;
      best = b;
    }
  }
  for (const st of [0.01, 0.002])
    for (let b = best - 5 * st, e = best + 5 * st; b <= e; b += st) {
      const p = power(b);
      if (p > bs) {
        bs = p;
        best = b;
      }
    }
  const int = Math.round(best);
  let snapped = best;
  if (Math.abs(int - best) < 0.06 && power(int) > bs * 0.97) snapped = int;
  const bpm = snapped,
    period = 60 / bpm;
  // phase from where onsets pile up inside the beat, 1 ms bins
  const bins = new Float64Array(200);
  for (let i = 0; i < env.length; i++) {
    const p = (i / FPS / period) % 1;
    bins[Math.floor(p * 200)]! += env[i]! * (1 + (4 * low[i]!) / (1 + flux[i]!));
  }
  let bi = 0,
    bv = 0;
  for (let i = 0; i < 200; i++) {
    const v = bins[i]! + 0.6 * (bins[(i + 1) % 200]! + bins[(i + 199) % 200]!);
    if (v > bv) {
      bv = v;
      bi = i;
    }
  }
  const win = N / 2 / RATE;
  const first = (((bi + 0.5) / 200) * period + win) % period;
  // steadiness: grid phase of 8 slices against the whole
  const whole = coef(bpm).ph;
  const drift: number[] = [];
  const seg = Math.floor(env.length / 8);
  for (let k = 0; k < 8; k++) {
    const c = coef(bpm, k * seg, (k + 1) * seg);
    if (c.mag < 0.08) continue;
    let d = c.ph - whole;
    d = Math.atan2(Math.sin(d), Math.cos(d));
    drift.push((d / (2 * Math.PI)) * period * 1000);
  }
  const clarity = coef(bpm).mag;
  // key
  const chroma = new Float64Array(12);
  stft(x, 8192, 4096, (m) => {
    const fr = new Float64Array(12);
    let t = 0;
    for (let k = 20; k < 740; k++) {
      const f = (k * RATE) / 8192;
      if (!(m[k]! > m[k - 1]! && m[k]! > m[k + 1]!)) continue;
      const p = (((Math.round(12 * Math.log2(f / 440)) + 9) % 12) + 12) % 12;
      const v = Math.log1p(m[k]!);
      fr[p]! += v;
      t += v;
    }
    if (t > 0) for (let i = 0; i < 12; i++) chroma[i]! += fr[i]! / t;
  });
  const MAJ = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88],
    MIN = [6.33, 2.68, 3.52, 5.38, 2.6, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17];
  const cor = (p: number[], r: number) => {
    let a = 0,
      b = 0;
    for (let i = 0; i < 12; i++) {
      a += chroma[i]!;
      b += p[i]!;
    }
    a /= 12;
    b /= 12;
    let n = 0,
      u = 0,
      v = 0;
    for (let i = 0; i < 12; i++) {
      const c = chroma[(i + r) % 12]! - a,
        q = p[i]! - b;
      n += c * q;
      u += c * c;
      v += q * q;
    }
    return n / Math.sqrt(u * v);
  };
  const NM = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
  const keys = NM.flatMap(
    (n, r) =>
      [
        [n, cor(MAJ, r)],
        [n + 'm', cor(MIN, r)],
      ] as [string, number][],
  ).sort((a, b) => b[1] - a[1]);
  return {
    bpm: +bpm.toFixed(3),
    raw: +best.toFixed(3),
    first,
    clarity: +clarity.toFixed(2),
    driftMs: +(Math.max(...drift) - Math.min(...drift)).toFixed(1),
    key: keys[0]![0],
    keyConf: +keys[0]![1].toFixed(2),
    second: keys[1]![0],
    keyMargin: +(keys[0]![1] - keys[1]![1]).toFixed(2),
  };
}
