import { beforeEach, expect, it, vi } from 'vitest';
import type { Track } from '../core/ports.ts';
import { createLockScreen } from './lock-screen.ts';

const track = (id: string): Track => ({ id, title: `Song ${id}`, artist: 'Somebody' });
const handlers = new Map<string, () => void>();
let mediaSession: { metadata: { title: string } | null; playbackState: string };

beforeEach(() => {
  const setActionHandler = (name: string, handler: () => void) => handlers.set(name, handler);
  mediaSession = Object.assign({ metadata: null, playbackState: 'none' }, { setActionHandler });
  vi.stubGlobal('navigator', { mediaSession });
  vi.stubGlobal('document', { baseURI: 'https://example.org/caffeine-dj/' });
  vi.stubGlobal(
    'MediaMetadata',
    class {
      constructor(facts: object) {
        Object.assign(this, facts);
      }
    },
  );
});

const buttons = () => ({ play: vi.fn(), pause: vi.fn(), next: vi.fn() });

it('shows the live song, and leaves it alone until another one is live', () => {
  const lockScreen = createLockScreen(buttons());
  lockScreen.show(track('a'), true);
  expect(mediaSession).toMatchObject({
    playbackState: 'playing',
    metadata: { title: 'Song a', artist: 'Somebody' },
  });
  const { metadata } = mediaSession;
  lockScreen.show(track('a'), false);
  expect(mediaSession.playbackState).toBe('paused');
  expect(mediaSession.metadata).toBe(metadata);
  lockScreen.show(track('b'), true);
  expect(mediaSession.metadata).toMatchObject({ title: 'Song b' });
  lockScreen.show(null, true);
  expect(mediaSession).toMatchObject({ playbackState: 'none', metadata: null });
});

it('shows the picture of the song, or else the icon of the app', () => {
  const lockScreen = createLockScreen(buttons());
  lockScreen.show({ ...track('a'), coverUrl: 'https://studio.example.org/cover' }, true);
  expect(mediaSession.metadata).toMatchObject({
    artwork: [{ src: 'https://studio.example.org/cover' }],
  });
  lockScreen.show(track('b'), true);
  expect(mediaSession.metadata).toMatchObject({
    artwork: [{ src: 'https://example.org/caffeine-dj/icons/icon-512.png', sizes: '512x512' }],
  });
});

it('passes the buttons on', () => {
  const pressed = buttons();
  createLockScreen(pressed);
  for (const name of ['play', 'pause', 'nexttrack']) handlers.get(name)!();
  for (const button of Object.values(pressed)) expect(button).toHaveBeenCalledOnce();
});

it('does without a lock screen where there is none', () => {
  vi.stubGlobal('navigator', {});
  expect(() => createLockScreen(buttons()).show(track('a'), true)).not.toThrow();
});
