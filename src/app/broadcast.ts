import type { OpenBroadcast } from '../core/bridge-api.ts';
import { SourceUnreachable, type Antenna, type Recorder } from '../core/ports.ts';

/** Half a minute. By then nobody is waiting for the music any more. */
const MOST_WAITING = 60;
const NO_ANSWER = 'The Mac does not answer, so the others hear nothing now.';

export interface BroadcastView {
  readonly state: 'off' | 'starting' | 'on';
  /** Where the other devices hear it. */
  readonly link: string | null;
  /** Why it did not begin, or ended by itself. */
  readonly problem: string | null;
}

const OFF: BroadcastView = { state: 'off', link: null, problem: null };

/** Hands what this page plays to the Mac, which passes it on to every device that opened the link. */
export class Broadcast {
  private readonly recorder: Recorder;
  private readonly antenna: Antenna;
  private readonly listeners = new Set<(view: BroadcastView) => void>();
  private shown = OFF;
  private stopRecording: (() => void) | null = null;
  private code: string | null = null;

  constructor(recorder: Recorder, antenna: Antenna) {
    this.recorder = recorder;
    this.antenna = antenna;
  }

  /** Calls back at once and after every change, as a Svelte store does. */
  subscribe(listener: (view: BroadcastView) => void): () => void {
    this.listeners.add(listener);
    listener(this.shown);
    return () => this.listeners.delete(listener);
  }

  async start(): Promise<void> {
    if (this.shown.state !== 'off') return;
    this.show({ ...OFF, state: 'starting' });
    try {
      const opened = await this.antenna.open();
      this.code = opened.code;
      this.stopRecording = this.recorder.record(this.sender(opened));
      this.show({ state: 'on', link: opened.link, problem: null });
    } catch (error) {
      this.end(error instanceof SourceUnreachable ? NO_ANSWER : (error as Error).message);
    }
  }

  stop(): void {
    this.end(null);
  }

  /** The Mac needs every piece, in order, so one that did not arrive goes again when the next one is there. */
  private sender({ code }: OpenBroadcast): (piece: ArrayBuffer) => void {
    const waiting: ArrayBuffer[] = [];
    let sending = false;
    let number = 0;
    return async (piece) => {
      waiting.push(piece);
      if (sending) return;
      sending = true;
      try {
        for (; waiting[0] && this.code === code; waiting.shift(), number++)
          await this.antenna.send(code, number, waiting[0]);
      } catch (error) {
        const isGone = !(error instanceof SourceUnreachable);
        if (this.code === code && (isGone || waiting.length > MOST_WAITING))
          this.end(isGone ? (error as Error).message : NO_ANSWER);
      } finally {
        sending = false;
      }
    };
  }

  private end(problem: string | null): void {
    this.stopRecording?.();
    // An empty piece says goodbye. Without it the Mac finds out by itself.
    if (this.code) this.antenna.send(this.code, 0, new ArrayBuffer(0)).catch(() => {});
    this.stopRecording = this.code = null;
    this.show({ ...OFF, problem });
  }

  private show(view: BroadcastView): void {
    this.shown = view;
    for (const listener of this.listeners) listener(view);
  }
}
