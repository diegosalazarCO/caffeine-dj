// Plays hours of a set without sound, faster than real time, and writes down every mix. The songs are those of a
// real library, but only as the Mac analysed them: no file is opened.
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { Session, type SessionOptions } from '../../src/app/session.ts';
import type { SoundCommand } from '../../src/core/conductor/state.ts';
import { beatAt, sourceAt, type Deck, type DeckId, type Segment } from '../../src/core/deck.ts';
import { FakeMixer } from '../../src/core/fake-mixer.ts';
import { dipOf } from '../../src/core/foresight.ts';
import { seededRandom } from '../../src/core/lib/random.ts';
import type { Mix, PlanStyle, Routine } from '../../src/core/plan.ts';
import type { Crate } from '../../src/core/ports.ts';
import { profileOf } from '../../src/core/profile.ts';
import type { TrackAnalysis } from '../../src/core/track.ts';

const TICK_S = 0.5;

export interface Song {
  readonly id: string;
  /** Absolute path of the file. */
  readonly file: string;
  readonly title: string;
  readonly artist?: string;
  readonly analysis: TrackAnalysis;
}

/** One handover, with where it falls in both songs. Bars count from the first downbeat of each. */
export interface PlayedMix {
  readonly mix: Mix;
  readonly from: Song;
  readonly to: Song;
  readonly startBar: number;
  /** Where the first song hands over: T0, but in a bridge the bar where it goes silent. */
  readonly leaveBar: number;
  readonly entryBar: number;
  /** Bar of the next song in the middle of the mix. */
  readonly middleBar: number;
  /** Bar of the next song at T1, and the second of its file. */
  readonly arrivalBar: number;
  readonly arrivalS: number;
  /** Music of the first song that is left when it goes silent. */
  readonly unheardS: number;
  /** How long the first song played alone. */
  readonly aloneS: number;
  /** How far the music sinks, as the DJ expects. Unknown in a bridge, a cut or a fade. */
  readonly dipLu: number | undefined;
  /** With these the DJ takes the same decision again. */
  readonly seed: number;
  readonly played: readonly PlanStyle[];
  readonly routines: readonly Routine[];
}

export interface PlayedSet {
  readonly mixes: readonly PlayedMix[];
  readonly touches: number;
  readonly problems: number;
  readonly hours: number;
}

/** The songs of a `bpm-cache.jsonl`, which holds one line for each measurement and the latest counts. */
export function readLibrary(cache: string, folder = dirname(cache)): Song[] {
  const songs = new Map<string, Song>();
  for (const line of readFileSync(cache, 'utf8').split('\n')) {
    if (!line) continue;
    const { key, title, artist, analysis } = JSON.parse(line);
    if (!analysis) continue;
    const file = resolve(folder, key);
    songs.set(key, { id: key, file, title: title ?? key, ...(artist && { artist }), analysis });
  }
  return [...songs.values()];
}

function cratesOf(songs: readonly Song[]): Crate[] {
  const byFolder = Object.entries(Object.groupBy(songs, ({ id }) => id.split('/')[0]!));
  return byFolder.map(([name, inside]) => ({
    ...{ id: name, name, keepOrder: false },
    tracks: inside!.map(({ id, title, artist, analysis }) => {
      const songId = /\[([^\]]+)\]\.\w+$/.exec(id)?.[1];
      return {
        ...{ id, title, profile: profileOf(analysis) },
        ...(songId && { songId }),
        ...(artist && { artist }),
      };
    }),
  }));
}

/** Remembers which file is on which deck, and every order. */
class NotingMixer extends FakeMixer {
  readonly fileOn = new Map<DeckId, ArrayBuffer>();
  onCommand: (command: SoundCommand) => void = () => {};

  override load(deck: DeckId, file: ArrayBuffer) {
    this.fileOn.set(deck, file);
    return super.load(deck, file);
  }

  override run(command: SoundCommand) {
    this.onCommand(command);
    super.run(command);
    // A night has many thousands of orders, and nobody asks for them again.
    this.commands.length = 0;
  }
}

/** As a set remembers them, the latest first. */
const lastTwo = <T>(all: readonly T[]): T[] => all.slice(-2).reverse();

/** Plays the library for so many hours. The same seed gives the same night. */
export async function playSet(
  songs: readonly Song[],
  { hours, seed, options = {} }: { hours: number; seed: number; options?: SessionOptions },
): Promise<PlayedSet> {
  const byId = new Map(songs.map((song) => [song.id, song]));
  const crates = cratesOf(songs);
  const mixer = new NotingMixer();
  const songOf = new Map<ArrayBuffer, Song>();
  const source = {
    crates: async () => crates,
    read: async (id: string) => {
      const audio = new ArrayBuffer(8);
      const song = byId.get(id)!;
      songOf.set(audio, song);
      return { audio, analysis: song.analysis };
    },
  };
  const session = new Session({ mixer, source }, { ...options, seed, random: seededRandom(seed) });

  const mixes: PlayedMix[] = [];
  const playing = new Map<DeckId, { deck: Deck; song: Song; aloneFromS: number }>();
  let touches = 0;
  const open = (id: DeckId, segments: readonly Segment[], aloneFromS: number) => {
    const song = songOf.get(mixer.fileOn.get(id)!)!;
    const [first, ...later] = segments;
    const deck: Deck = { id, analysis: song.analysis, segments: [first!, ...later], entryBar: 0 };
    playing.set(id, { deck, song, aloneFromS });
    return { deck, song };
  };
  mixer.onCommand = (command) => {
    if (command.type === 'touch') touches++;
    if (command.type === 'play') open(command.start.deck, command.start.segments, mixer.timeS);
    if (command.type === 'changeTempo') {
      const on = playing.get(command.deck)!;
      const segments: Deck['segments'] = [...on.deck.segments, command.segment];
      playing.set(command.deck, { ...on, deck: { ...on.deck, segments } });
    }
    if (command.type !== 'mix') return;
    const { mix } = command;
    const live = playing.get(mix.outgoing)!;
    const { deck, song } = open(mix.incoming.deck, mix.incoming.segments, mix.endS);
    const barAt = (of: Deck, timeS: number) => beatAt(of, timeS) / of.analysis.grid.beatsPerBar;
    const { drums, beats } = mix.plan;
    const goneS = drums ? mix.beatTimesS[drums.aloneBeats[0]]! : mix.endS;
    mixes.push({
      ...{ mix, from: live.song, to: song },
      startBar: barAt(live.deck, mix.startS),
      leaveBar: barAt(live.deck, drums ? goneS : mix.startS),
      entryBar: barAt(deck, mix.incoming.segments[0]!.atS),
      middleBar: barAt(deck, mix.beatTimesS[Math.floor(beats / 2)]!),
      arrivalBar: barAt(deck, mix.endS),
      arrivalS: sourceAt(deck, mix.endS),
      unheardS: live.song.analysis.musicEndS - sourceAt(live.deck, goneS),
      aloneS: mix.startS - live.aloneFromS,
      dipLu: dipOf(mix, live.deck, deck),
      seed: seed + mixes.length,
      played: lastTwo(mixes.map((other) => other.mix.plan.style)),
      routines: lastTwo(mixes.flatMap((other) => other.mix.plan.drums?.routine ?? [])),
    });
  };

  await session.refresh();
  session.start();
  for (; mixer.timeS < hours * 3600; mixer.timeS += TICK_S) {
    session.tick();
    // The next song is loaded in many small steps.
    await new Promise((next) => setImmediate(next));
  }
  return { mixes, touches, problems: session.view().problems.size, hours };
}
