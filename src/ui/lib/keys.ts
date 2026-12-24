import type { Preset } from '../../core/style.ts';

/** On a phone there is room for four. The other styles are left to the DJ. */
export const PRESETS: readonly { readonly value: Preset; readonly label: string }[] = [
  { value: 'auto', label: 'Auto' },
  { value: 'blend', label: 'Blend' },
  { value: 'sweep', label: 'Sweep' },
  { value: 'glitch', label: 'Glitch' },
];

/** A number is a key from 1 to 9: how the Selector mixes, or where the live Remixer goes. */
export type KeyCommand = 'play' | 'mixNext' | 'build' | number;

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
      return /^[1-9]$/.test(event.key) ? Number(event.key) : null;
  }
}
