/** interp = how the lane travels FROM the previous point TO this one. Times are beats after T0 (master beats). */
export type Interp = 'step' | 'lin' | 'exp' | 'cos' | 'sin';
export type Point = readonly [beat: number, value: number, interp: Interp];
export type Lane = 'fader' | 'low' | 'mid' | 'high' | 'hpf' | 'flDepth' | 'flFb' | 'roll' | 'brake';
export type DeckLanes = Partial<Record<Lane, readonly Point[]>>;
export interface Plan {
  readonly id: string;
  readonly bars: number;
  readonly beatMatched: boolean;
  readonly out: DeckLanes;
  readonly in: DeckLanes;
}
export const KILL = -60,
  HPF_OFF = 20,
  SW = 1 / 4,
  NEUTRAL: Record<Lane, number> = {
    fader: 1,
    low: 0,
    mid: 0,
    high: 0,
    hpf: HPF_OFF,
    flDepth: 0,
    flFb: 0,
    roll: 0,
    brake: 0,
  };

export function blend(bars: 8 | 16): Plan {
  const E = bars * 4,
    H = E / 2;
  return {
    id: `blend${bars}`,
    bars,
    beatMatched: true,
    out: {
      fader: [
        [0, 1, 'step'],
        [E, 0, 'cos'],
      ],
      low: [
        [0, 0, 'step'],
        [H - SW, 0, 'step'],
        [H, KILL, 'lin'],
      ],
      mid: [
        [0, 0, 'step'],
        [H, 0, 'step'],
        [E, -12, 'lin'],
      ],
      high: [
        [0, 0, 'step'],
        [H, 0, 'step'],
        [E, -12, 'lin'],
      ],
    },
    in: {
      fader: [
        [0, 0, 'step'],
        [E, 1, 'sin'],
      ],
      low: [
        [0, KILL, 'step'],
        [H - SW, KILL, 'step'],
        [H, 0, 'lin'],
      ],
      mid: [
        [0, -12, 'step'],
        [H, 0, 'lin'],
      ],
      high: [
        [0, -12, 'step'],
        [H / 2, 0, 'lin'],
      ],
    },
  };
}
export function sweep(bars: 8 | 16): Plan {
  const E = bars * 4,
    H = E / 2;
  return {
    id: `sweep${bars}`,
    bars,
    beatMatched: true,
    out: {
      fader: [
        [0, 1, 'step'],
        [E, 0, 'step'],
      ],
      hpf: [
        [0, HPF_OFF, 'step'],
        [H, 100, 'exp'],
        [E, 500, 'exp'],
      ],
      flDepth: [
        [0, 0, 'step'],
        [E, 0.8, 'lin'],
      ],
      flFb: [
        [0, 0, 'step'],
        [H, 0, 'step'],
        [E, 0.7, 'lin'],
      ],
    },
    in: {
      fader: [
        [0, 0, 'step'],
        [H, 0, 'step'],
        [E - 4, 0.5, 'lin'],
        [E, 1, 'step'],
      ],
      low: [
        [0, KILL, 'step'],
        [E, 0, 'step'],
      ],
      mid: [
        [0, KILL, 'step'],
        [E, 0, 'step'],
      ],
      high: [[0, 0, 'step']],
    },
  };
}
export function glitch(bars: 8 | 16): Plan {
  const E = bars * 4,
    R = E - bars; // the roll takes the last quarter: 2 of 8 bars, 4 of 16
  return {
    id: `glitch${bars}`,
    bars,
    beatMatched: true,
    out: {
      fader: [
        [0, 1, 'step'],
        [E, 0, 'step'],
      ],
      hpf: [
        [0, HPF_OFF, 'step'],
        [R, HPF_OFF, 'step'],
        [E, 250, 'exp'],
      ],
      roll: [
        [0, 0, 'step'],
        [R, 1, 'step'],
        [E - bars / 2, 0.5, 'step'],
        [E - bars / 4, 0.25, 'step'],
        [E - bars / 8, 0.125, 'step'],
        [E, 0, 'step'],
      ],
    },
    in: {
      fader: [
        [0, 0, 'step'],
        [R, 0.5, 'lin'],
        [R, 0, 'step'],
        [E, 1, 'step'],
      ],
      low: [
        [0, KILL, 'step'],
        [E, 0, 'step'],
      ],
      mid: [
        [0, KILL, 'step'],
        [E, 0, 'step'],
      ],
      high: [[0, 0, 'step']],
    },
  };
}
/** Tempo cannot be matched: no overlap at all. Tape stop on A's last two beats, B from its own downbeat at native speed. */
export const brakeCut: Plan = {
  id: 'brakeCut',
  bars: 1,
  beatMatched: false,
  out: {
    fader: [
      [0, 1, 'step'],
      [3.75, 1, 'step'],
      [4, 0, 'lin'],
    ],
    brake: [
      [0, 0, 'step'],
      [2, 0, 'step'],
      [4, 1, 'lin'],
    ],
  },
  in: {
    fader: [
      [0, 0, 'step'],
      [4, 1, 'step'],
    ],
  },
};
/** Hard swap on a downbeat (Build & Drop into the next track). */
export const dropCut: Plan = {
  id: 'dropCut',
  bars: 0,
  beatMatched: false,
  out: { fader: [[0, 0, 'step']] },
  in: { fader: [[0, 1, 'step']] },
};

export function valueAt(
  points: readonly Point[] | undefined,
  beat: number,
  neutral: number,
): number {
  if (!points?.length || beat < points[0]![0]) return neutral;
  let prev = points[0]!;
  for (const p of points) {
    if (p[0] <= beat) {
      prev = p;
      continue;
    }
    const u = (beat - prev[0]) / (p[0] - prev[0]),
      a = prev[1],
      b = p[1];
    switch (p[2]) {
      case 'step':
        return a;
      case 'lin':
        return a + (b - a) * u;
      case 'exp':
        return a * (b / a) ** u;
      case 'cos':
        return b + (a - b) * Math.cos((u * Math.PI) / 2);
      case 'sin':
        return a + (b - a) * Math.sin((u * Math.PI) / 2);
    }
  }
  return prev[1];
}
export const at = (p: Plan, side: 'out' | 'in', lane: Lane, beat: number) =>
  valueAt(p[side][lane], beat, side === 'in' && lane === 'fader' ? 0 : NEUTRAL[lane]);
export const ALL: readonly Plan[] = [
  blend(8),
  blend(16),
  sweep(8),
  sweep(16),
  glitch(8),
  glitch(16),
  brakeCut,
  dropCut,
];
