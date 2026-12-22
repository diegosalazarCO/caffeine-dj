#!/bin/bash
# Runs under macOS /bin/bash 3.2: no arrays-with-set-u, no ${x,,}, no wait -n, no mapfile.
set -eu
cd "$(dirname "$0")"
PORT="${PORT:-8765}"; export PORT
export TAILSCALE_BE_CLI=1                     # stops the .app binary from opening its GUI
die() { echo "start-studio: $*" >&2; exit 1; }
for tool in node ffmpeg ffprobe yt-dlp; do command -v "$tool" >/dev/null 2>&1 || die "$tool not found (brew install node ffmpeg yt-dlp)"; done

TS=""
for c in "$(command -v tailscale 2>/dev/null || true)" /usr/local/bin/tailscale /opt/homebrew/bin/tailscale /Applications/Tailscale.app/Contents/MacOS/Tailscale; do
  if [ -n "$c" ] && [ -x "$c" ]; then TS="$c"; break; fi
done

TS_HOST=""; TS_PID=""
if [ -n "$TS" ]; then
  TS_HOST="$("$TS" status --json --peers=false 2>/dev/null | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{try{const j=JSON.parse(s);if(j.BackendState==="Running")process.stdout.write(j.Self.DNSName.replace(/\.$/,""))}catch{}})')"
fi
export TS_HOST

NODE_PID=""
cleanup() {
  trap - EXIT INT TERM
  # Plain ifs: with set -e, a failed kill in "[ ... ] && kill" would end this function and leave node running.
  if [ -n "$TS_PID" ]; then kill "$TS_PID" 2>/dev/null || true; fi
  if [ -n "$NODE_PID" ]; then kill "$NODE_PID" 2>/dev/null || true; fi
  wait 2>/dev/null || true
  return 0
}
trap cleanup EXIT; trap 'cleanup; exit 130' INT; trap 'cleanup; exit 143' TERM

caffeinate -i node server.ts &                # caffeinate execs node, so $! is node itself
NODE_PID=$!
i=0
until curl -fsS -o /dev/null "http://127.0.0.1:$PORT/api/status.json" 2>/dev/null; do
  kill -0 "$NODE_PID" 2>/dev/null || die "server exited"
  i=$((i + 1)); [ "$i" -lt 50 ] || die "server did not answer"
  sleep 0.2
done
echo "Local:  http://localhost:$PORT/"
if [ -n "$TS_HOST" ]; then
  if "$TS" serve status --json 2>/dev/null | grep -q '"AllowFunnel"'; then die "Funnel is on for this machine: run 'tailscale funnel reset' first"; fi
  "$TS" serve --yes --https=443 "http://127.0.0.1:$PORT" >/dev/null &   # foreground mode: config vanishes when it exits
  TS_PID=$!
  sleep 1
  if kill -0 "$TS_PID" 2>/dev/null; then
    echo "iPhone: https://$TS_HOST/"
  else
    TS_PID=""
    echo "iPhone: off (tailscale serve did not start; try 'tailscale serve --https=443 off' first)"
  fi
else
  echo "iPhone: off (Tailscale not installed or not connected)"
fi
wait "$NODE_PID"
