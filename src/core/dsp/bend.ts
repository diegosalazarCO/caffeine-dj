/** Bends everything above `knee` so that it never passes `ceiling`. Below it, nothing changes. */
export function bend(sample: number, knee: number, ceiling: number): number {
  const over = Math.abs(sample) - knee;
  if (over <= 0) return sample;
  const room = ceiling - knee;
  return Math.sign(sample) * (knee + room * Math.tanh(over / room));
}
