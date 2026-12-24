import type { Preset } from '../../core/style.ts';

/** On a phone there is room for four. The other styles are left to the DJ. */
export const PRESETS: readonly { readonly value: Preset; readonly label: string }[] = [
  { value: 'auto', label: 'Auto' },
  { value: 'blend', label: 'Blend' },
  { value: 'sweep', label: 'Sweep' },
  { value: 'glitch', label: 'Glitch' },
];

/** A number is one from 1 to 10: how the Selector mixes, or a genre of the live Remixer. */
export type KeyCommand = 'play' | 'mixNext' | 'build' | 'again' | number;

/** The tenth has the 0, which lies beside the 9. After that a keyboard has no more digits. */
const LAST_DIGIT = 10;
/** The key for one of many, counted from 1. */
export const digitFor = (number: number): string | undefined =>
  number > LAST_DIGIT ? undefined : String(number % LAST_DIGIT);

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
    case 'l':
      return 'again';
    default:
      return /^[0-9]$/.test(event.key) ? Number(event.key) || LAST_DIGIT : null;
  }
}
