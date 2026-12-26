import { fileURLToPath } from 'node:url';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import { defineConfig } from 'vitest/config';

const allIn = (folder: string) => `${fileURLToPath(new URL(folder, import.meta.url))}/**`;

export default defineConfig({
  // Relative, because the same build is served from /caffeine-dj/ on GitHub Pages
  // and from / by the Mac bridge.
  base: './',
  plugins: [svelte()],
  // What is built there would reload the page here: the browser tests, and the copies of this folder in which other sessions
  // work. The whole path is given, as a session in such a copy still has to see its own files.
  server: { watch: { ignored: ['.claude/worktrees', 'tests/e2e/dist'].map(allIn) } },
  test: {
    // Many tests render or measure real audio with ffmpeg, which is slow on a busy machine.
    testTimeout: 30_000,
    include: ['{src,shared,scripts,local-bridge}/**/*.test.ts'],
    // A test gets every stylesheet empty, except this one: `palette.test.ts` measures its colours.
    css: { include: [/\/palette\.css/] },
  },
});
