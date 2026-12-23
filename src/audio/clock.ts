/** Resolves when the audio clock reaches a time. It waits as long as the clock stands still. */
export function clockReaches(ctx: BaseAudioContext, timeS: number): Promise<void> {
  if (ctx.currentTime >= timeS) return Promise.resolve();
  return new Promise((resolve) => {
    const alarm = new ConstantSourceNode(ctx, { offset: 0 });
    alarm.onended = () => {
      alarm.disconnect();
      resolve();
    };
    alarm.connect(ctx.destination);
    alarm.start();
    alarm.stop(timeS);
  });
}

/**
 * Resolves when the clock runs. A phone can refuse to start it, as during a call, and start it at a later
 * tap. An offline context starts only once everything is ready, so it never has to wait.
 */
export function clockRuns(ctx: BaseAudioContext): Promise<void> {
  const runs = () => ctx.state === 'running' || ctx instanceof OfflineAudioContext;
  if (runs()) return Promise.resolve();
  return new Promise((resolve) => {
    const check = () => {
      if (!runs()) return;
      ctx.removeEventListener('statechange', check);
      resolve();
    };
    ctx.addEventListener('statechange', check);
  });
}
