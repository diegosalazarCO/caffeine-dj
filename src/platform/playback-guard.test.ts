import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createPlaybackGuard } from './playback-guard.ts';

/** An audio context with a clock that a test can stop. */
class FakeContext extends EventTarget {
  state = 'suspended';
  stuck = false;
  startedAtMs = 0;
  readonly calls: string[] = [];

  get currentTime() {
    return this.state === 'running' && !this.stuck ? (Date.now() - this.startedAtMs) / 1000 : 0;
  }

  async resume() {
    this.calls.push('resume');
    this.change('running');
  }

  async suspend() {
    this.calls.push('suspend');
    this.change('suspended');
  }

  change(state: string) {
    this.state = state;
    if (state === 'running') this.startedAtMs = Date.now() - 1;
    this.dispatchEvent(new Event('statechange'));
  }
}

const page = Object.assign(new EventTarget(), { visibilityState: 'visible' });
const show = (visibilityState: string) => {
  page.visibilityState = visibilityState;
  page.dispatchEvent(new Event('visibilitychange'));
};

let ctx: FakeContext;
let audioSession: { type: string };
let locks: { released: boolean; release: () => Promise<void> }[];
let interrupted: boolean[];

beforeEach(() => {
  vi.useFakeTimers();
  ctx = new FakeContext();
  audioSession = { type: 'auto' };
  locks = [];
  interrupted = [];
  page.visibilityState = 'visible';
  const request = async () => {
    const lock = { released: false, release: async () => void (lock.released = true) };
    locks.push(lock);
    return lock;
  };
  vi.stubGlobal('document', page);
  vi.stubGlobal('navigator', { audioSession, wakeLock: { request } });
});
afterEach(() => vi.useRealTimers());

const guard = () =>
  createPlaybackGuard(ctx as unknown as AudioContext, (now) => interrupted.push(now));
const settle = () => vi.advanceTimersByTimeAsync(2000);

describe('the playback guard', () => {
  it('starts sound and wake lock inside the tap, and gets past the silent switch', () => {
    void guard().start();
    expect(audioSession.type).toBe('playback');
    expect(ctx.calls).toEqual(['resume']);
    expect(locks).toHaveLength(1);
  });

  it('says nothing is wrong when the listener starts, pauses and starts again', async () => {
    const { start, pause } = guard();
    await start();
    await settle();
    await pause();
    await settle();
    await start();
    await settle();
    expect(interrupted).not.toContain(true);
    expect(ctx.calls).toEqual(['resume', 'suspend', 'resume']);
  });

  it('reports a call, and picks the music up again when the page comes back', async () => {
    await guard().start();
    ctx.change('interrupted');
    expect(interrupted.at(-1)).toBe(true);
    show('hidden');
    expect(ctx.state).toBe('interrupted');
    show('visible');
    expect(ctx.state).toBe('running');
    expect(interrupted.at(-1)).toBe(false);
  });

  it('respects a pause on the lock screen until somebody taps', async () => {
    await guard().start();
    ctx.change('suspended');
    show('hidden');
    show('visible');
    page.dispatchEvent(new Event('click'));
    await settle();
    expect(ctx.state).toBe('suspended');
    expect(interrupted.at(-1)).toBe(true);
  });

  it('starts a stuck phone a second time, and asks for a tap when that does not help', async () => {
    await guard().start();
    ctx.change('interrupted');
    ctx.stuck = true;
    show('visible');
    await vi.advanceTimersByTimeAsync(600);
    expect(ctx.calls).toEqual(['resume', 'resume', 'suspend', 'resume']);
    await settle();
    expect(interrupted.at(-1)).toBe(true);
  });

  it('asks for a tap when the phone refuses to start the sound', async () => {
    ctx.resume = () => Promise.reject(new DOMException('no', 'InvalidStateError'));
    await guard().start();
    expect(interrupted).toEqual([true]);
  });

  it('keeps the screen on only while music is wanted, and again after a visit elsewhere', async () => {
    const { start, pause } = guard();
    await start();
    locks[0]!.released = true;
    show('hidden');
    show('visible');
    expect(locks).toHaveLength(2);
    await vi.advanceTimersByTimeAsync(0);
    await pause();
    expect(locks[1]!.released).toBe(true);
    show('visible');
    expect(locks).toHaveLength(2);
  });
});
