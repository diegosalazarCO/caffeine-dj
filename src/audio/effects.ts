export interface FlangerNode {
  readonly node: AudioNode;
  readonly wet: AudioParam;
  readonly feedback: AudioParam;
}

// All of these need `loadWorklets` first. At rest all but the echo give back exactly what they get.

export function createFlanger(ctx: BaseAudioContext): FlangerNode {
  const node = createWorklet(ctx, 'flanger');
  return {
    node,
    wet: node.parameters.get('wet')!,
    feedback: node.parameters.get('feedback')!,
  };
}

/** Gives back only the repeats, one every `everyS` seconds. */
export function createRepeats(ctx: BaseAudioContext): {
  node: AudioNode;
  everyS: AudioParam;
  feedback: AudioParam;
} {
  const node = createWorklet(ctx, 'echo');
  return {
    node,
    everyS: node.parameters.get('everyS')!,
    feedback: node.parameters.get('feedback')!,
  };
}

/** Repeats a slice of what it heard. `backS` is how many seconds behind it plays. */
export function createRoll(ctx: BaseAudioContext): { node: AudioNode; backS: AudioParam } {
  const node = createWorklet(ctx, 'roll');
  return { node, backS: node.parameters.get('backS')! };
}

/** Stops like a record. `amount` goes from 0, full speed, to 1, stopped. */
export function createBrake(ctx: BaseAudioContext): { node: AudioNode; amount: AudioParam } {
  const node = createWorklet(ctx, 'brake');
  return { node, amount: node.parameters.get('amount')! };
}

/** Lets nothing past -1 dBFS, and delays everything by 5 ms. */
export function createLimiter(ctx: BaseAudioContext): AudioNode {
  return createWorklet(ctx, 'limiter');
}

function createWorklet(ctx: BaseAudioContext, name: string): AudioWorkletNode {
  return new AudioWorkletNode(ctx, name, { outputChannelCount: [2] });
}
