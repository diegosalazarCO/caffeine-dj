/** `5,012` */
export function grouped(count: number): string {
  return count.toLocaleString('en');
}

export function songs(count: number): string {
  if (!count) return 'No songs';
  return `${grouped(count)} ${count === 1 ? 'song' : 'songs'}`;
}

/** As the Mac counts them: `6.4`, and `20` for a round number. */
export function gigabytes(bytes: number): string {
  return (bytes / 1e9).toFixed(1).replace('.0', '');
}
