#!/bin/bash
# Runs under macOS /bin/bash 3.2: no arrays with set -u, no ${x,,}, no wait -n, no mapfile.
set -eu
cd "$(dirname "$0")"
PORT="${PORT:-8765}"; export PORT
export TAILSCALE_BE_CLI=1                     # stops the .app binary from opening its GUI
die() { echo "start-studio: $*" >&2; exit 1; }
for tool in node ffmpeg ffprobe yt-dlp; do
  command -v "$tool" >/dev/null 2>&1 || die "$tool not found. Run: npm run doctor"
done
for tool in ffmpeg ffprobe; do
  "$tool" -version >/dev/null 2>&1 || die "ffmpeg is on your Mac but does not start. Paste: brew reinstall ffmpeg"
done
HERE="http://localhost:$PORT/"
STATUS="http://127.0.0.1:$PORT/api/status.json"
show_app() {                                  # nothing happens where there is no "open" command
  if [ -z "${STUDIO_NO_OPEN:-}" ] && command -v open >/dev/null 2>&1; then open "$HERE" || true; fi
}
seconds() {                                   # $1 when it is digits, with a dot between them or none. Otherwise $2
  case "$1" in
    ''|*[!0-9.]*|*.*.*|.*|*.) echo "$2" ;;
    *) echo "$1" ;;
  esac
}
ANSWER_S="$(seconds "${STUDIO_ANSWER_S:-}" 2)"  # how long a studio may take to answer
SERVE_S="$(seconds "${STUDIO_SERVE_S:-}" 1)"    # how long tailscale serve gets to fail. The tests give both less
is_studio() {                                 # another program can answer on this port, or never answer
  curl -fsS --max-time "$ANSWER_S" "$STATUS" 2>/dev/null | grep -q '"mode":"studio"'
}
stop_if_running() {
  if is_studio; then
    echo "The studio is already running: $HERE"
    show_app
    exit 0
  fi
}
stop_if_running

# The site is built here so that the owner never has to, and never opens an old one.
if [ ! -d ../node_modules ] || [ ../package-lock.json -nt ../node_modules ]; then
  echo "Preparing the app. This happens once."
  (cd .. && npm ci --ignore-scripts --no-audit --no-fund --loglevel=error) || die "npm ci failed"
fi
(cd .. && npm run --silent build -- --logLevel error) || die "the app did not build"

TS=""
for c in "$(command -v tailscale 2>/dev/null || true)" /usr/local/bin/tailscale /opt/homebrew/bin/tailscale /Applications/Tailscale.app/Contents/MacOS/Tailscale; do
  if [ -n "$c" ] && [ -x "$c" ]; then TS="$c"; break; fi
done

TS_HOST=""; TS_PID=""
if [ -n "$TS" ]; then
  TS_HOST="$("$TS" status --json --peers=false 2>/dev/null | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{try{const j=JSON.parse(s);if(j.BackendState==="Running")process.stdout.write(j.Self.DNSName.replace(/\.$/,""))}catch{}})')"
fi
export TS_HOST
if [ -n "$TS_HOST" ] && "$TS" serve status --json 2>/dev/null | grep -q '"AllowFunnel"'; then
  die "Tailscale Funnel would publish your music to the internet. Run 'tailscale funnel reset' first"
fi

NODE_PID=""
cleanup() {
  trap - EXIT INT TERM HUP
  # Plain ifs: with set -e, a failed kill in "[ ... ] && kill" would end this function and leave node running.
  if [ -n "$TS_PID" ]; then kill "$TS_PID" 2>/dev/null || true; fi
  if [ -n "$NODE_PID" ]; then kill "$NODE_PID" 2>/dev/null || true; fi
  wait 2>/dev/null || true
  return 0
}
trap cleanup EXIT
trap 'cleanup; exit 130' INT
trap 'cleanup; exit 143' TERM
trap 'cleanup; exit 129' HUP

stop_if_running                               # started twice, while the app was being built
node server.ts &
NODE_PID=$!
caffeinate -i -w "$NODE_PID" 2>/dev/null &    # keeps the Mac awake until node ends, then ends too
i=0
until is_studio; do
  kill -0 "$NODE_PID" 2>/dev/null || die "server exited"
  i=$((i + 1)); [ "$i" -lt 50 ] || die "server did not answer"
  sleep 0.2
done
echo "This Mac: $HERE"
show_app
if [ -n "$TS_HOST" ]; then
  # In the foreground, so that the address goes when this ends. What it prints can be a link to switch it on.
  "$TS" serve --yes --https=443 "http://127.0.0.1:$PORT" &
  TS_PID=$!
  sleep "$SERVE_S"
  if kill -0 "$TS_PID" 2>/dev/null; then
    echo "iPhone:   https://$TS_HOST/"
  else
    TS_PID=""
    echo "iPhone:   off (tailscale serve did not start; try 'tailscale serve --https=443 off' first)"
  fi
else
  echo "iPhone:   off (Tailscale not installed or not connected)"
fi
echo "Leave this window open. Ctrl-C stops the studio."
wait "$NODE_PID"
