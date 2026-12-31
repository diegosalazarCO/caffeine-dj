# On the owner's Mac

Steps come from the Homebrew and Tailscale documentation, read in December 2026. All but the last, the Home
Screen, have been done. On 2026-12-23 music from the studio played on the owner's iPhone over Tailscale, and the owner
says that it went on smoothly with the phone locked. Nobody has reported yet how it goes over mobile data.

## Once

```bash
brew install node yt-dlp ffmpeg
```

```bash
brew install --cask tailscale-app
```

1. In the Tailscale app: Settings, CLI integration, Install Now. Sign in on the Mac and on the iPhone with
   the same account.
2. **Choose the Mac's Tailscale name before the next step.** Turning on HTTPS publishes that name for ever in
   public certificate logs. `studio` is better than `diegos-macbook-pro`. It also works without the website:
   `TAILSCALE_BE_CLI=1 /Applications/Tailscale.app/Contents/MacOS/Tailscale set --hostname=studio`.
3. In the Tailscale admin console, under DNS: enable MagicDNS, then HTTPS Certificates. MagicDNS was on already.
4. On the iPhone, open the `https://….ts.net` address in Safari, then Share, Add to Home Screen.

`brew install --cask tailscale-app` stops at a `Password:` prompt, where typed letters do not show. Running it a second
time meanwhile says "already installed", although there is no `/Applications/Tailscale.app` yet.

The first request to the new address took about 24 seconds, probably to make the certificate. The next took 0.01 seconds.

Homebrew's installer also installs Apple's Command Line Tools and makes them the active developer folder. On a
Mac with Xcode, `xcodebuild` then stops working (seen on macOS 27.2, 2026-12-22). To go back, with the path of
the Xcode in use:

```bash
sudo xcode-select --switch /Applications/Xcode.app/Contents/Developer
```

If downloads start failing, first run `brew upgrade yt-dlp`. If they still fail, yt-dlp's own wiki describes the next
step, a PO token plugin. Do not add it before it is needed.

## Every time

```bash
npm run studio
```

- The Mac must stay on and open. `caffeinate -i` stops it sleeping when idle, but closing the lid still
  sleeps it unless it has power, a display and a keyboard attached.
- The address works only for devices signed in to the owner's Tailscale account.
- The public demo on GitHub Pages and the studio are different addresses, so iOS installs them as two apps.

## Launcher traps

- macOS ships bash 3.2: no `mapfile`, `${x,,}`, `wait -n`, or empty arrays under `set -u`. Its `date`, `stat`,
  `sed` and `readlink` differ from Linux, so do that work in Node.
- The Tailscale command can be in `/usr/local/bin`, `/opt/homebrew/bin` or inside the app bundle. Started from
  the bundle it opens a window unless `TAILSCALE_BE_CLI=1` is set.
- `open <address>` shows the app in the browser. It is skipped where the command is missing or `STUDIO_NO_OPEN` is
  set, which the tests rely on.
- `STUDIO_ANSWER_S` and `STUDIO_SERVE_S` shorten the two waits of the launcher for the tests: how long another program
  on the port may take to answer, 2 s, and the pause after `tailscale serve`, 1 s. Anything that is not a number falls
  back to those.
- The launcher takes a port for a running studio only when it answers `"mode":"studio"`, within two seconds. Another
  program can answer everything, or accept and never answer. It asks at the start, again after the build, because the
  owner may have started it twice meanwhile, and while it waits for its own server.
- Homebrew can leave an ffmpeg that no longer starts, after it has replaced a library. Every song would then look
  damaged, so the launcher and the sync first run `ffmpeg -version` and `ffprobe -version`.
- Show what `tailscale serve` prints. By its source, it waits when HTTPS is not switched on for the account, and
  prints the link that switches it on. It then goes on by itself.
- `tailscale serve` runs in the foreground as a child of the launcher, so stopping the launcher also removes
  the phone's access. `--bg` would leave it open after a reboot, and it also
  stops the launcher from starting its own: `tailscale serve --https=443 off` clears it.

## By hand

```bash
tailscale serve status --json
```

```bash
tailscale serve reset
```
