import { describe, expect, it } from 'vitest';
import {
  cablePath,
  describeEffects,
  effectsAt,
  MIDDLE,
  pointAt,
  positionAt,
  positionForKeys,
} from './pad.ts';

const pad = { width: 400, height: 200 };
const wordsAt = (x: number, y: number) => describeEffects(effectsAt(positionAt({ x, y }, pad)));

describe('a finger on the pad', () => {
  it('goes from -1 to 1, with up and right positive', () => {
    expect(positionAt({ x: 200, y: 100 }, pad)).toEqual(MIDDLE);
    expect(positionAt({ x: 400, y: 0 }, pad)).toEqual({ x: 1, y: 1 });
    expect(positionAt({ x: 100, y: 150 }, pad)).toEqual({ x: -0.5, y: -0.5 });
  });

  it('stays at the side when it slides off', () => {
    expect(positionAt({ x: 900, y: -50 }, pad)).toEqual({ x: 1, y: 1 });
  });

  it('has the handle exactly under it', () => {
    const finger = { x: 130, y: 170 };
    const { x, y } = pointAt(positionAt(finger, pad), pad);
    expect(x).toBeCloseTo(finger.x);
    expect(y).toBeCloseTo(finger.y);
  });

  it('hears what it does in words', () => {
    expect(wordsAt(0, 100)).toBe('Underwater 100%');
    expect(wordsAt(400, 200)).toBe('Thin 100%, Swirl 100%');
    expect(wordsAt(200, 0)).toBe('Echo 100%');
  });

  it('changes nothing while it rests around the middle, and starts from nothing beyond', () => {
    // 8 % of the way to each side: 16 of 200 pixels, and 8 of 100.
    expect(wordsAt(215, 93)).toBe('No effect');
    expect(wordsAt(220, 100)).toBe('Thin 2%');
  });
});

describe('the arrow keys', () => {
  const press = (...keys: string[]) => positionForKeys(new Set(keys));

  it('push the pad like a joystick, two at a time too', () => {
    expect(press('ArrowUp')).toEqual({ x: 0, y: 0.7 });
    expect(press('ArrowLeft', 'ArrowDown')).toEqual({ x: -0.7, y: -0.7 });
  });

  it('cancel each other out', () => {
    expect(press('ArrowLeft', 'ArrowRight')).toEqual(MIDDLE);
  });
});

it('ends every cable at the handle, and draws a straight cross at rest', () => {
  const handle = { x: 120, y: 30 };
  for (const side of ['left', 'right', 'top', 'bottom'] as const)
    expect(cablePath(side, handle, pad)).toMatch(/ 120 30$/);
  expect(cablePath('left', { x: 200, y: 100 }, pad)).toBe('M0 100C100 100 100 100 200 100');
  expect(cablePath('top', { x: 200, y: 100 }, pad)).toBe('M200 0C200 50 200 50 200 100');
});
