import { spawn } from 'node:child_process';
import { once } from 'node:events';
import path from 'node:path';
import { expect, it, vi } from 'vitest';

const TERMINAL = path.join(import.meta.dirname, 'terminal.ts');
vi.setConfig({ testTimeout: 30_000 });

it('stops in good order when the window goes away in the middle of a line', async () => {
  // A closed pipe breaks a write the way a closed window does.
  const command = `
    import { once } from 'node:events';
    import { runCommand } from ${JSON.stringify(TERMINAL)};
    await runCommand(async (signal) => {
      const writing = setInterval(() => process.stdout.write('progress\\n'), 5);
      await once(signal, 'abort');
      clearInterval(writing);
      console.error('cleaned up');
      return 0;
    });`;
  const child = spawn(process.execPath, ['--input-type=module', '--eval', command], {
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let errors = '';
  child.stderr.on('data', (chunk) => (errors += chunk));
  await once(child.stdout, 'data');
  child.stdout.destroy();
  const [code] = await once(child, 'close');
  expect(errors).toContain('cleaned up');
  expect(code).toBe(130);
});
