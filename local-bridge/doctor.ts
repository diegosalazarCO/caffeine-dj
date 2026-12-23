// npm run doctor
// Checks that this Mac can download and play, and says what to paste if it cannot.
import { checkMac, type Check } from './checks.ts';
import { findProgram } from './programs.ts';
import { runCommand } from './terminal.ts';

const REMEDIES = [
  ['missing', 'install'],
  ['broken', 'reinstall'],
] as const;

function nextStep(wrong: readonly Check[], hasHomebrew: boolean): string {
  if (!wrong.length) return 'Your Mac is ready. Next: npm run sync';
  const paste = REMEDIES.flatMap(([state, command]) => {
    const formulas = wrong.flatMap((check) => (check.state === state && check.formula) || []);
    return formulas.length ? `  brew ${command} ${formulas.join(' ')}` : [];
  });
  if (!paste.length) return 'Fix the line marked "missing", then run this again.';
  const homebrew = hasHomebrew
    ? ''
    : 'First install Homebrew: open https://brew.sh and paste the command it shows.\n';
  return `${homebrew}Paste this, then run npm run doctor again:\n\n${paste.join('\n')}\n`;
}

await runCommand(async (signal) => {
  const checks = await checkMac(signal);
  for (const { name, state, says } of checks) console.log(`${state.padEnd(8)} ${name}: ${says}`);
  const wrong = checks.filter(({ state }) => state === 'missing' || state === 'broken');
  console.log(`\n${nextStep(wrong, (await findProgram('brew')) !== null)}`);
  return wrong.length ? 1 : 0;
});
