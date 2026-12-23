import { fileURLToPath } from 'node:url';
import { mergeConfig } from 'vite';
import site from '../../../vite.config.ts';

const here = (path: string) => fileURLToPath(new URL(path, import.meta.url));

/** The audio harness, built exactly like the site but kept out of `dist`, which gets published. */
export default mergeConfig(site, {
  root: here('.'),
  publicDir: false,
  build: {
    outDir: here('../dist'),
    emptyOutDir: true,
    rollupOptions: { input: here('./harness.html') },
  },
});
