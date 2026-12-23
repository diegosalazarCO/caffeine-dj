import type { Preset } from '../../core/transition.ts';

export const PRESETS: readonly { readonly preset: Preset; readonly label: string }[] = [
  { preset: 'blend', label: 'Blend' },
  { preset: 'sweep', label: 'Sweep' },
  { preset: 'glitch', label: 'Glitch' },
];

export type KeyCommand = 'play' | 'mixNext' | 'build' | Preset;

/**
 * What a key means anywhere on the page. Shift is left alone: together with Tab it is how people who
 * use the keyboard walk back, and that must not start a roll.
 */
export function keyCommand(event: KeyboardEvent): KeyCommand | null {
  if (event.repeat || event.ctrlKey || event.metaKey || event.altKey) return null;
  switch (event.key.toLowerCase()) {
    case ' ':
      return 'play';
    case 'n':
      return 'mixNext';
    case 'b':
      return 'build';
    default:
      return PRESETS[Number(event.key) - 1]?.preset ?? null;
  }
}
