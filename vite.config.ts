import { svelte } from '@sveltejs/vite-plugin-svelte';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  // Relative, because the same build is served from /caffeine-dj/ on GitHub Pages
  // and from / by the Mac bridge.
  base: './',
  plugins: [svelte()],
  test: {
    // Many tests render or measure real audio with ffmpeg, which is slow on a busy machine.
    testTimeout: 30_000,
    include: ['{src,shared,scripts,local-bridge}/**/*.test.ts'],
  },
});
