import type { DeckId } from '../core/deck.ts';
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
  readonly rack: MasterRack;
}

/** Safe before the first tap, so that starting needs no more downloads. */
export async function loadWorklets(ctx: BaseAudioContext): Promise<void> {
  if (!ctx.audioWorklet) throw new Error('Sound needs a secure address (https or localhost)');
  const urls = [stretchUrl, rollUrl, brakeUrl, flangerUrl, echoUrl, limiterUrl];
  await Promise.all(urls.map((url) => ctx.audioWorklet.addModule(url)));
}

/** Builds the two decks and the master rack. Call it once, after the context has been resumed. */
export async function createEngine(ctx: BaseAudioContext): Promise<Engine> {
  await loadWorklets(ctx);
  const rack = new MasterRack(ctx);
  rack.output.connect(ctx.destination);
  const [A, B] = await Promise.all([SoundDeck.create(ctx), SoundDeck.create(ctx)]);
  for (const { strip } of [A, B]) strip.output.connect(rack.input);
  return { decks: { A, B }, rack };
}
