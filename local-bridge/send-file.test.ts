import { fstatSync, mkdtempSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { IncomingMessage, ServerResponse } from 'node:http';
import { Socket } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { sendFile } from './send-file.ts';

let folder: string;
beforeEach(() => (folder = mkdtempSync(path.join(tmpdir(), 'send-file-'))));
afterEach(() => rmSync(folder, { recursive: true }));

/** How many times this process has the file open. */
function timesOpen(file: string): number {
  const { ino, dev } = statSync(file);
  return readdirSync('/dev/fd').filter((fd) => {
    try {
      const open = fstatSync(Number(fd));
      return open.ino === ino && open.dev === dev;
    } catch {
      return false; // the one that listed the folder is closed again
    }
  }).length;
}

// Node ends the whole server when it finds a file that nobody closed.
it('closes the file when the player has hung up before the first byte', async () => {
  const song = path.join(folder, 'song.webm');
  writeFileSync(song, 'sound');
  const req = new IncomingMessage(new Socket());
  req.method = 'GET';
  const res = new ServerResponse(req);
  res.destroy();
  await sendFile(req, res, song, 'audio/webm').catch(() => {});
  expect(timesOpen(song)).toBe(0);
});
