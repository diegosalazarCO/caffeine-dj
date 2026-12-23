import type { Track } from '../core/ports.ts';

export interface LockScreenButtons {
  readonly play: () => void;
  readonly pause: () => void;
  readonly next: () => void;
}

/** Shows the song on the lock screen, and answers the buttons there and on headphones. */
export function createLockScreen({ play, pause, next }: LockScreenButtons) {
  const { mediaSession } = navigator;
  let shown: string | null = null;
  mediaSession?.setActionHandler('play', play);
  mediaSession?.setActionHandler('pause', pause);
  mediaSession?.setActionHandler('nexttrack', next);
  return {
    /** Cheap to call with every change of the session. */
    show(track: Track | null, playing: boolean) {
      if (!mediaSession) return;
      mediaSession.playbackState = track ? (playing ? 'playing' : 'paused') : 'none';
      if ((track?.id ?? null) === shown) return;
      shown = track?.id ?? null;
      mediaSession.metadata =
        track &&
        new MediaMetadata({
          title: track.title,
          artist: track.artist ?? '',
          // One picture only: from several, each browser picks its own favourite.
          artwork: [track.coverUrl ? { src: track.coverUrl } : icon()],
        });
    },
  };
}

function icon(): MediaImage {
  const src = new URL('icons/icon-512.png', document.baseURI).href;
  return { src, sizes: '512x512', type: 'image/png' };
}
