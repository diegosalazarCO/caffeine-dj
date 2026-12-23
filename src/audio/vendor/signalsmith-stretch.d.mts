/** A complete change. A partial one inherits "not playing" from the change before it. */
export interface StretchSegment {
  /** Audio-clock time at which second `input` of the track is heard. */
  output: number;
  input: number;
  rate: number;
  active: boolean;
  /** Seconds in the track. Equal values mean no loop. */
  loopStart: number;
  loopEnd: number;
}

export interface StretchNode extends AudioWorkletNode {
  /** Replaces every change queued at or after `segment.output`. */
  schedule(segment: StretchSegment): Promise<StretchSegment>;
  /** Appends one array per channel. Resolves to the seconds held so far. */
  addBuffers(channels: Float32Array[], transfer: Transferable[]): Promise<number>;
  /** Frees whole buffers that end before `toSeconds`, or all of them. */
  dropBuffers(toSeconds?: number): Promise<{ start: number; end: number }>;
  latency(): Promise<number>;
  configure(config: {
    blockMs: number;
    intervalMs: number;
    splitComputation: boolean;
  }): Promise<void>;
  /** The audio thread calls back about this often while the deck plays. */
  setUpdateInterval(seconds: number, callback: () => void): Promise<void>;
}

declare const SignalsmithStretch: {
  (context: BaseAudioContext, options: AudioWorkletNodeOptions): Promise<StretchNode>;
  moduleUrl?: string;
};
export default SignalsmithStretch;
