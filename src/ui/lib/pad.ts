/** What the mixer gets. Both axes go from -1 to 1, and right and up are positive. */
export interface PadPosition {
  readonly x: number;
  readonly y: number;
}

/** Pixels from the top left corner of the pad. */
export interface Point {
  readonly x: number;
  readonly y: number;
}

export interface Size {
  readonly width: number;
  readonly height: number;
}

export type Side = 'left' | 'right' | 'top' | 'bottom';

export const MIDDLE: PadPosition = { x: 0, y: 0 };
/** A thumb that rests around the middle changes nothing. The mixer keeps to the same rule. */
const DEAD_ZONE = 0.08;

/** The place on the pad that is closest to a finger, which may have slid off. */
export function positionAt(finger: Point, { width, height }: Size): PadPosition {
  const within = (share: number) => Math.min(1, Math.max(-1, share * 2 - 1));
  return { x: within(finger.x / width), y: within(1 - finger.y / height) };
}

export function pointAt({ x, y }: PadPosition, { width, height }: Size): Point {
  return { x: ((x + 1) / 2) * width, y: ((1 - y) / 2) * height };
}

/** Where the arrow keys that are down push it, as a joystick does. */
export function positionForKeys(held: ReadonlySet<string>): PadPosition {
  const push = (key: string) => (held.has(key) ? 0.7 : 0);
  return { x: push('ArrowRight') - push('ArrowLeft'), y: push('ArrowUp') - push('ArrowDown') };
}

/** One effect for each side, in words for somebody who never heard of a filter. */
export function effectsAt({ x, y }: PadPosition) {
  return [
    { side: 'left', label: 'Underwater', amount: amountOf(-x) },
    { side: 'right', label: 'Thin', amount: amountOf(x) },
    { side: 'top', label: 'Echo', amount: amountOf(y) },
    { side: 'bottom', label: 'Swirl', amount: amountOf(-y) },
  ] as const;
}

function amountOf(push: number): number {
  return Math.max(0, (push - DEAD_ZONE) / (1 - DEAD_ZONE));
}

/** For a screen reader. */
export function describeEffects(effects: ReturnType<typeof effectsAt>): string {
  const active = effects.filter(({ amount }) => amount);
  return active.map(nameEffect).join(', ') || 'No effect';
}

export function nameEffect({ label, amount }: { label: string; amount: number }): string {
  return amount ? `${label} ${Math.round(amount * 100)}%` : label;
}

/** A cable from the middle of one side to the handle at `to`. It leaves its side straight. */
export function cablePath(side: Side, { x, y }: Point, { width, height }: Size): string {
  const [middleX, middleY] = [width / 2, height / 2];
  if (side === 'left' || side === 'right') {
    const from = side === 'left' ? 0 : width;
    const bend = (from + x) / 2;
    return `M${from} ${middleY}C${bend} ${middleY} ${bend} ${y} ${x} ${y}`;
  }
  const from = side === 'top' ? 0 : height;
  const bend = (from + y) / 2;
  return `M${middleX} ${from}C${middleX} ${bend} ${x} ${bend} ${x} ${y}`;
}

/** The four plugs at the outer ends of the cables. */
export function endsPath({ width, height }: Size): string {
  const [middleX, middleY] = [width / 2, height / 2];
  const half = 7;
  return (
    `M2.5 ${middleY - half}v${2 * half}M${width - 2.5} ${middleY - half}v${2 * half}` +
    `M${middleX - half} 2.5h${2 * half}M${middleX - half} ${height - 2.5}h${2 * half}`
  );
}
