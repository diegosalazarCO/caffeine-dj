/** Whether two maps say the same. */
export function sameEntries<Key, Value>(
  a: ReadonlyMap<Key, Value>,
  b: ReadonlyMap<Key, Value>,
): boolean {
  return a.size === b.size && [...a].every(([key, value]) => b.get(key) === value);
}
