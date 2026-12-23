/** All a program gets from our environment, so that no key or token of the owner's reaches one. */
export function programEnv(): NodeJS.ProcessEnv {
  const { PATH, HOME, LANG, TMPDIR } = process.env;
  return { PATH, HOME, LANG, TMPDIR };
}
