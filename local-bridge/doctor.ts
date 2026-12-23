// npm run doctor
// Checks that this Mac can download and play, and says what to paste if it cannot.
import { checkMac, type Check } from './checks.ts';
import { findProgram } from './programs.ts';
import { runCommand } from './terminal.ts';

function nextStep(missing: readonly Check[], hasHomebrew: boolean): string {
  if (!missing.length) return 'Your Mac is ready. Next: npm run sync';
  const install = missing.flatMap((check) => check.install ?? []);
  if (!install.length) return 'Fix the line marked "missing", then run this again.';
  const homebrew = hasHomebrew
    ? ''
    : 'First install Homebrew: open https://brew.sh and paste the command it shows.\n';
  return `${homebrew}Paste this, then run npm run doctor again:\n\n  brew install ${install.join(' ')}\n`;
}

await runCommand(async (signal) => {
  const checks = await checkMac(signal);
  for (const { name, state, says } of checks) console.log(`${state.padEnd(8)} ${name}: ${says}`);
  const missing = checks.filter((check) => check.state === 'missing');
  console.log(`\n${nextStep(missing, (await findProgram('brew')) !== null)}`);
  return missing.length ? 1 : 0;
});
