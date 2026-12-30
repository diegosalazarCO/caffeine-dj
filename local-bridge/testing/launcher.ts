// start-studio.sh on a throwaway Mac: a copy of the app, and stand-ins for npm, tailscale, caffeinate and open.
import { cpSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { FakeMac, type RunningCommand } from './fake-mac.ts';

const REPO = path.join(import.meta.dirname, '../..');

export interface Launcher {
  mac: FakeMac;
  /** The copy of the app. Its `dist` holds a page, so the stand-in for npm has nothing to build. */
  app: string;
  launch(): RunningCommand;
  /** What the stand-ins were asked, one line each. */
  log(): string;
  /** The times the browser was opened, and with what. */
  opened(): string[];
}

/** For the `beforeEach` of a test file. Its `afterEach` destroys the Mac. */
export function prepareLauncher(): Launcher {
  const mac = new FakeMac();
  // The stand-in for tailscale never fails to start, so nothing is learnt by giving it a second for that.
  mac.settings.STUDIO_SERVE_S = '0.1';
  const app = path.join(mac.root, 'app');
  for (const part of ['local-bridge', 'shared', 'src/core', 'package.json', 'package-lock.json'])
    cpSync(path.join(REPO, part), path.join(app, part), { recursive: true });
  mkdirSync(path.join(app, 'node_modules'));
  mkdirSync(path.join(app, 'dist/api'), { recursive: true });
  writeFileSync(path.join(app, 'dist/index.html'), 'the app');
  writeFileSync(path.join(app, 'dist/api/status.json'), '{"mode":"demo"}');

  for (const program of ['curl', 'dirname', 'grep', 'sleep']) mac.link(program);
  const record = (name: string) => `echo "${name} $*" >> "${mac.root}/log"`;
  mac.install('npm', record('npm'));
  mac.install('open', record('open'));
  mac.install(
    'caffeinate',
    `${record('caffeinate')}\nwhile kill -0 "$3" 2>/dev/null; do sleep 0.1; done`,
  );
  mac.install(
    'tailscale',
    `${record('tailscale')}
case "$1 $2" in
  "status --json") echo '{"BackendState":"Running","Self":{"DNSName":"studio.tail1.ts.net."}}' ;;
  "serve status") cat "${mac.root}/funnel" 2>/dev/null || echo '{}' ;;
  "serve --yes") echo $$ > "${mac.root}/serve-pid"; exec sleep 1000 ;;
esac`,
  );

  const launcher = path.join(app, 'local-bridge/start-studio.sh');
  const log = () => readFileSync(path.join(mac.root, 'log'), 'utf8');
  return {
    ...{ mac, app, log },
    launch: () => mac.exec(launcher),
    opened: () => log().match(/^open .*$/gm) ?? [],
  };
}
