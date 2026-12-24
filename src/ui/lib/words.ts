import type { PlayerReport } from '../../core/jam/ports.ts';

/** `5,012` */
export function grouped(count: number): string {
  return count.toLocaleString('en');
}

export function songs(count: number): string {
  if (!count) return 'No songs';
  return `${grouped(count)} ${count === 1 ? 'song' : 'songs'}`;
}

/** Of a remix. */
export const parts = (count: number): string =>
  `${grouped(count)} ${count === 1 ? 'part' : 'parts'}`;

/** Of the live Remixer. */
export const styles = (count: number): string => `${count} ${count === 1 ? 'style' : 'styles'}`;

/** For the owner to read out after a night with the phone. */
export function nightReport({ late, longestWaitS, bytes }: PlayerReport): string {
  return `Late ${late}, longest wait ${longestWaitS.toFixed(1)} s, ${Math.round(bytes / 1e6)} MB`;
}

/** As the Mac counts them: `6.4`, and `20` for a round number. */
export function gigabytes(bytes: number): string {
  return (bytes / 1e9).toFixed(1).replace('.0', '');
}

/** `CC BY-NC-SA` for `CC-BY-NC-SA-3.0-US`. The version is on the page that the link leads to. */
export function licenceName(license: string): string {
  return license.replace(/-\d.*$/, '').replace('CC-', 'CC ');
}
