import { prefersReducedMotion } from 'svelte/motion';

/** The start page stays until its plug is in, and then gives way to the player. */
export const HANDOVER = { delay: 260, duration: 180 };

/** Movement for those who want it: with reduced motion everything is there at once. */
export function motion<T extends { duration: number; delay?: number }>(options: T): T {
  return prefersReducedMotion.current ? { ...options, duration: 0, delay: 0 } : options;
}
