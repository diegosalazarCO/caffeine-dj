// A cable is stiff. Where the skin bends sharply, from the shin over the ankle into the foot, it cuts the corner.
import type { Cable } from './lay.ts';
import { POINT } from './scene.ts';
import { ROWS } from './shape.ts';

/** So many points to each side count for where a cable is, the nearest the most. */
const REACHES = 9;
const COUNTS: readonly number[] = (() => {
  const bell = Array.from({ length: REACHES + 1 }, (_, i) => Math.exp(-((i / 5) ** 2)));
  const all = 2 * bell.reduce((a, b) => a + b, 0) - bell[0]!;
  return bell.map((count) => count / all);
})();

export class Corners {
  private readonly points: Float32Array;
  /** Where the points of one cable go. */
  private readonly x = new Float64Array(ROWS);
  private readonly y = new Float64Array(ROWS);

  constructor(points: Float32Array) {
    this.points = points;
  }

  /** Moves the points of a cable on the skin that are at a corner. Its first and last stay where they are. */
  cut({ first, rows, cuts }: Cable, share: number): void {
    const { points, x, y } = this;
    const last = rows.length - 1;
    let from = 0;
    while (from <= last && cuts[from] === 0) from++;
    for (let i = from; i <= last; i++) {
      const at = (first + i) * POINT;
      // The same way to both sides, so that a cable keeps its direction at its last point.
      const reach = Math.min(REACHES, i, last - i);
      let sumX = 0;
      let sumY = 0;
      let all = 0;
      for (let k = -reach; k <= reach; k++) {
        const count = COUNTS[Math.abs(k)]!;
        sumX += count * points[at + k * POINT]!;
        sumY += count * points[at + k * POINT + 1]!;
        all += count;
      }
      x[i] = points[at]! + share * cuts[i]! * (sumX / all - points[at]!);
      y[i] = points[at + 1]! + share * cuts[i]! * (sumY / all - points[at + 1]!);
    }
    for (let i = from; i <= last; i++) {
      points[(first + i) * POINT] = x[i]!;
      points[(first + i) * POINT + 1] = y[i]!;
    }
  }
}
