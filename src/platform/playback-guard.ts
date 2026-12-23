/** How long a woken clock may stand still before we believe that the phone is stuck. */
const STUCK_MS = 500;

export interface PlaybackGuard {
  /** Has to run inside a click. */
  start(): Promise<void>;
  /** Fade the master out first: Safari can replay a scrap of old sound after a stop. */
  pause(): Promise<void>;
}

/**
 * Keeps the sound and the screen alive on a phone. `onInterrupted` hears `true` when the sound stopped
 * although nobody paused it here, as for a phone call or a pause on the lock screen, and `false` when it
 * is back. The reasons and sources are in `.claude/skills/mobile-ui/references/iphone.md`.
 */
export function createPlaybackGuard(
  ctx: AudioContext,
  onInterrupted: (interrupted: boolean) => void,
): PlaybackGuard {
  let wanted = false;
  let hasPlayed = false;
  /** Counts starts and pauses, so that an old check does not judge a newer one. */
  let turn = 0;
  let lock: WakeLockSentinel | null = null;
  let asking = false;

  const keepScreenOn = async () => {
    if (!wanted || asking || (lock && !lock.released) || document.visibilityState !== 'visible')
      return;
    asking = true;
    // Refused on low battery, for example. The music does not depend on it.
    lock = (await navigator.wakeLock?.request('screen').catch(() => null)) ?? null;
    asking = false;
    if (!wanted) letScreenSleep();
  };
  const letScreenSleep = () => {
    void lock?.release();
    lock = null;
  };

  /** After a call Safari can report `running` while its clock stands still. */
  const isStuck = async (mine: number) => {
    const before = ctx.currentTime;
    await new Promise((resolve) => setTimeout(resolve, STUCK_MS));
    return mine === turn && ctx.state === 'running' && ctx.currentTime === before;
  };
  const unstick = async () => {
    const mine = ++turn;
    if (!(await isStuck(mine))) return;
    // Not awaited: on a stuck phone these may never answer.
    void ctx
      .suspend()
      .then(() => ctx.resume())
      .catch(() => {});
    if (await isStuck(mine)) onInterrupted(true);
  };
  // Not for `suspended`: that is somebody's pause on the lock screen, which we must respect.
  const recover = () => {
    if (!wanted || (ctx.state as string) !== 'interrupted') return;
    ctx.resume().catch(() => {});
    void unstick();
  };

  ctx.addEventListener('statechange', () => {
    if (ctx.state === 'running') hasPlayed = true;
    onInterrupted(wanted && ctx.state !== 'running');
  });
  document.addEventListener('click', recover, { capture: true });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible') return;
    recover();
    void keepScreenOn();
  });

  return {
    start() {
      wanted = true;
      // Without this the silent switch mutes everything.
      const { audioSession } = navigator as { audioSession?: { type: string } };
      if (audioSession) audioSession.type = 'playback';
      if (hasPlayed) void unstick();
      // Both calls need the live gesture, so neither may wait for the other.
      const resumed = ctx.resume();
      void keepScreenOn();
      return resumed.catch(() => onInterrupted(true));
    },
    pause() {
      wanted = false;
      turn++;
      letScreenSleep();
      return ctx.suspend();
    },
  };
}
