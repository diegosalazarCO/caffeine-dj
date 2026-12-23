export function songs(count: number): string {
  if (!count) return 'No songs yet';
  return `${count} ${count === 1 ? 'song' : 'songs'}`;
}

/** As the Mac counts them: `6.4`, and `20` for a round number. */
export function gigabytes(bytes: number): string {
  return (bytes / 1e9).toFixed(1).replace('.0', '');
}
