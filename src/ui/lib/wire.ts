/** Half the height of the twist, and the length of one turn. */
const TWIST_RADIUS = 4;
const TURN = 14;

/**
 * One song as a cable from left to right at height `y`: a single line, and a twisted pair where two
 * songs sound together.
 */
export function wirePaths(
  length: number,
  y: number,
  twist: { readonly from: number; readonly to: number } | null,
): { readonly single: string; readonly pair: string } {
  if (!twist) return { single: `M0 ${y}H${length}`, pair: '' };
  const { from, to } = twist;
  // Whole half turns, so that both strands meet again at the end.
  const halfTurns = Math.max(2, Math.round((2 * (to - from)) / TURN));
  const half = (to - from) / halfTurns;
  const strand = (first: 1 | -1) => {
    const bows = Array.from({ length: halfTurns }, (_, i) => {
      const side = i % 2 ? -first : first;
      // A quadratic curve reaches half the height of its control point.
      return `q${half / 2} ${side * TWIST_RADIUS * 2} ${half} 0`;
    });
    return `M${from} ${y}${bows.join('')}`;
  };
  return { single: `M0 ${y}H${from}M${to} ${y}H${length}`, pair: strand(1) + strand(-1) };
}
