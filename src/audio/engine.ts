import type { DeckId } from '../core/deck.ts';
import { SourceUnreachable } from '../core/ports.ts';
import { Drummer } from './drummer.ts';
import { Ears } from './ears.ts';
import { MasterRack } from './master-rack.ts';
import { SoundDeck } from './sound-deck.ts';
import stretchUrl from './vendor/signalsmith-stretch.mjs?worker&url';
import brakeUrl from './worklets/brake.worklet.ts?worker&url';
import echoUrl from './worklets/echo.worklet.ts?worker&url';
import flangerUrl from './worklets/flanger.worklet.ts?worker&url';
import limiterUrl from './worklets/limiter.worklet.ts?worker&url';
import rollUrl from './worklets/roll.worklet.ts?worker&url';

export interface Engine {
  readonly decks: Readonly<Record<DeckId, SoundDeck>>;
  /** Our own band. */
  readonly drummer: Drummer;
  readonly rack: MasterRack;
  readonly ears: Ears;
}

/** How often each file did not arrive. */
const misses = new Map<string, number>();

/** Whether this browser has what the engine is made of. */
export function canMakeSound(): boolean {
  return 'AudioContext' in globalThis && 'audioWorklet' in AudioContext.prototype;
}

/** Safe before the first tap, so that starting needs no more downloads. Can be tried again. */
export async function loadWorklets(ctx: BaseAudioContext): Promise<void> {
  if (!ctx.audioWorklet) throw new Error('This browser has no audio worklets');
  const urls = [stretchUrl, rollUrl, brakeUrl, flangerUrl, echoUrl, limiterUrl];
  await Promise.all(urls.map((url) => loadWorklet(ctx, url)));
}

async function loadWorklet(ctx: BaseAudioContext, url: string): Promise<void> {
  const missed = misses.get(url) ?? 0;
  try {
    // A context never asks again for an address that failed, so every new try needs a new one.
    await ctx.audioWorklet.addModule(missed ? `${url}?${missed}` : url);
  } catch {
    misses.set(url, missed + 1);
    throw new SourceUnreachable('A part of the sound did not arrive');
  }
}

/** Builds the two decks and the master rack. Call it once, after the context has been resumed. */
export async function createEngine(ctx: BaseAudioContext): Promise<Engine> {
  await loadWorklets(ctx);
  const rack = new MasterRack(ctx);
  rack.output.connect(ctx.destination);
  const [A, B] = await Promise.all([SoundDeck.create(ctx), SoundDeck.create(ctx)]);
  const drummer = new Drummer(ctx);
  for (const { output } of [A.strip, B.strip, drummer]) output.connect(rack.input);
  const outputs = { A: A.strip.output, B: B.strip.output, band: drummer.output };
  return { decks: { A, B }, drummer, rack, ears: new Ears(ctx, outputs, rack.output) };
}
