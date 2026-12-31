// The real interface and the real session over a mixer without sound, for the browser tests. A test moves
// the clock by hand, through `stage` on the window. The public build does not contain this page.
//
// It shows the demo, or with `?studio=mac` and `?studio=phone` the owner's playlists. The demo has loops for the genres
// in `loops`, as in `loops=house,cumbia`, and without it none. `library` names one of those in libraries.ts, `leftout` the ids of playlists, and `mood` and `figure` what was chosen the last time.
// `library=live` has the live Remixer, played by fake-booth.ts, and `dj=selector` begins with the other DJ. There, `locked`
// names the genres that were locked in the last time, `held` layers whose files are still on their way, or the `next`
// variation, `missing` genres without enough loops, and `single` parts with one song only. `titles=long` has long ones, and
// with `guest=none` no song fits as a guest. With `run` the clock goes by itself, for somebody who looks.
import { mount } from 'svelte';
import { writable } from 'svelte/store';
import { DEMO_OPTIONS } from '../../app/demo.ts';
import { Session } from '../../app/session.ts';
import { WRONG_SONGS } from '../../app/view.ts';
import { FakeMixer } from '../../core/fake-mixer.ts';
import { STYLES } from '../../core/jam/loops.ts';
import { CHOSEN_SET, MOODS, sortByMood } from '../../core/mood.ts';
import { SourceUnreachable, type Crate, type Mixer } from '../../core/ports.ts';
import App from '../App.svelte';
import { FakeBooth } from './fake-booth.ts';
import { FakeStudio } from './fake-studio.ts';
import { analysisOf, DEMO, LIBRARIES, playlist } from './libraries.ts';

const wants = new URLSearchParams(location.search);
const studio = wants.has('studio') ? new FakeStudio(wants.get('studio') === 'mac') : null;
let crates: readonly Crate[] = studio
  ? LIBRARIES[wants.get('library') ?? 'small']!
  : [
      {
        ...{ id: 'demo', name: 'Songs', keepOrder: true },
        tracks: DEMO[wants.get('library') ?? 'famous']!,
      },
    ];
const mixer = new FakeMixer();
const interrupted = writable(false);
const figure = writable(wants.get('figure') ?? undefined);
/** What the interface asked for, with the time of the clock. */
const calls: [string, ...unknown[]][] = [];
/** Songs that a test wants to fail or to keep waiting. */
const broken = new Set(wants.get('broken')?.split(','));
const waiting = new Map<string, () => void>();
const held = new Set(wants.get('held')?.split(','));
let online = !wants.has('offline');
/** The line breaks during the first listing. */
let cut = wants.has('cut');
if (!online) studio?.answers(false);

const source = {
  async crates() {
    if (!online || cut) {
      cut = false;
      throw new SourceUnreachable('No network');
    }
    return crates;
  },
  async read(id: string) {
    if (!online) throw new SourceUnreachable('No network');
    if (held.has(id)) await new Promise<void>((arrive) => waiting.set(id, arrive));
    const audio = new ArrayBuffer(4);
    if (broken.has(id)) mixer.brokenFiles.add(audio);
    const { profile } = crates.flatMap(({ tracks }) => tracks).find((track) => track.id === id)!;
    return { audio, analysis: analysisOf(profile?.grid.bpm ?? 120) };
  },
};

const leftOut = wants.get('leftout')?.split(',') ?? [];
const moods = MOODS.filter((mood) => mood === wants.get('mood'));
const options = {
  ...(studio ? { maxSoloBars: 32, nothingPlays: WRONG_SONGS } : DEMO_OPTIONS),
  wish: { moods, leftOut },
};
const session = new Session({ mixer, source }, options);
(mixer as Mixer).movePad = (x, y) => void calls.push(['movePad', x, y]);
mixer.pause = async () => void calls.push(['pause']);
mixer.resume = async () => {
  calls.push(['resume']);
  interrupted.set(false);
};
const { releasePad } = mixer;
mixer.releasePad = (neutralAtS: number) => {
  calls.push(['releasePad']);
  releasePad.call(mixer, neutralAtS);
};

/** The genres that the demo has loops for. */
const own = wants.get('loops')?.split(',');
const missing = new Set(
  own ? STYLES.filter((style) => !own.includes(style)) : wants.get('missing')?.split(','),
);
const booth =
  own || wants.get('library') === 'live'
    ? new FakeBooth(session, mixer, {
        on: wants.get('dj') !== 'selector',
        locked: STYLES.filter((style) => wants.get('locked')?.split(',').includes(style)),
        held,
        missing,
        hidesMissing: own !== undefined,
        single: new Set(wants.get('single')?.split(',')),
        hasLongTitles: wants.get('titles') === 'long',
        hasGuests: wants.get('guest') !== 'none',
        tapped: (...call) => void calls.push(call),
      })
    : null;
/** Whoever plays. */
const player = booth ?? session;

const TICK_S = 0.2;
const channel = new MessageChannel();
/** Lets everything that waits run once, without the pause that browsers add to timers. */
const turn = () =>
  new Promise((resolve) => {
    channel.port1.onmessage = resolve;
    channel.port2.postMessage(null);
  });

const stage = {
  calls,
  commands: () => mixer.commands.map(({ type }) => type),
  view: () => player.view(),
  /** How often the rows of the grid were worked out. */
  handReads: () => booth?.handReads,
  async advance(seconds: number) {
    for (let left = seconds; left > 1e-9; left -= TICK_S) {
      mixer.timeS += Math.min(TICK_S, left);
      player.tick();
      await turn();
    }
  },
  /** Moves the clock until the session is in `phase`, and `seconds` further. */
  async until(phase: string, seconds = 0) {
    for (let i = 0; player.view().phase !== phase; i++) {
      if (i > 5000) throw new Error(`never reached ${phase}`);
      await stage.advance(TICK_S);
    }
    await stage.advance(seconds);
  },
  /** What each deck plays, in bands. Nothing, until a test says something else. */
  sound: mixer.sound,
  interrupt: () => interrupted.set(true),
  deliver: (id: string) => {
    held.delete(id);
    waiting.get(id)?.();
    booth?.deliver(id);
  },
  /** The watch on the Mac asks for the songs again as soon as it answers. */
  async goOnline() {
    online = true;
    studio?.answers(true);
    if (studio) await session.refresh();
  },
  goOffline() {
    online = false;
    studio?.answers(false);
  },
  studio,
  moodsOf(id: string) {
    const moods = sortByMood(
      session.view().crates.flatMap(({ tracks }) => tracks),
      studio ? undefined : CHOSEN_SET,
    );
    return MOODS.filter((mood) => moods.get(mood)?.some((track) => track.id === id));
  },
  /** A download has brought songs. */
  async bring(name: string, count: number) {
    crates = [...crates.filter((crate) => crate.name !== name), playlist(name, count)];
    await session.refresh();
  },
};
export type Stage = typeof stage;
Object.assign(window, { stage });

if (wants.has('run')) {
  const stepS = 0.1;
  setInterval(() => void stage.advance(stepS), 1000 * stepS);
}

mount(App, {
  target: document.getElementById('app')!,
  props: { session: player, board: booth, interrupted, studio, figure },
});
