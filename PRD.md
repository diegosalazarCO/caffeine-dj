# Product Requirements Document (PRD): `caffeine-dj`

| Field | Specification |
| :--- | :--- |
| **Project Name** | `caffeine-dj` |
| **Document Version** | 1.0 (Autonomous Execution Spec) |
| **Target Platforms** | Desktop Web, Mobile Web / iPhone PWA (iOS 18.4+ / iOS 26+), Local macOS Studio Bridge |
| **Hosting & Cost Model** | **$0/month** (GitHub Pages static hosting + Local Mac 20 GB storage + Tailscale Personal) |
| **Primary Audience** | Non-DJs, Portfolio Visitors, and Personal Mobile Use |
| **Visuals Scope** | **Deferred to Next Step (Phase 5)** — Current build focuses on audio engineering, autonomous mixing, and a clean minimal touch-first UI. |

---

## 1. Executive Vision & Dual-Mode Strategy

**`caffeine-dj`** is a browser-based, autonomous DJ instrument that turns any playlist into a continuous, beat-matched mix playable by anyone—zero DJ experience required.

To support both a zero-cost public portfolio and a large personal music library, `caffeine-dj` operates as a **single codebase with two automatic runtime modes**:

1. **Portfolio Mode (Public GitHub Pages):** Zero-setup, one-click experience. Loads 4–5 bundled, license-verified Creative Commons (CC BY / CC0) electronic tracks (pre-analyzed BPM/beat grids, <15 MB total) plus a client-side local file/folder drop zone so visitors can test their own files in memory without uploading them.
2. **Studio Mode (Personal Mac + iPhone via Tailscale):** When opened from the owner's private Tailscale HTTPS URL (or `localhost`), the frontend detects the local Mac Bridge API, unlocks the owner's **20 GB Mac crate library** (`~/DJ-Crates/`), enables remote track browsing/queuing from iPhone, and exposes a local-only **Playlist Ingestion** workflow to convert and download playlists directly to the Mac's disk.

### Core Guardrails (Non-Negotiable for Autonomous Execution)
* **Zero Copyrighted Audio in Git:** Never commit copyrighted music or unofficial pop remixes. Only CC BY / CC0 demo tracks belong in `public/demo-tracks/`, with full attribution in `CREDITS.md`.
* **Strict Static/Local Separation:** Playlist downloading/conversion (`yt-dlp` + `ffmpeg`) must **only** exist in `local-bridge/` and run locally on macOS. It must never be bundled into GitHub Pages or executed in GitHub Actions.
* **Impossible to Sound Bad:** Every user interaction (filter sweeps, flanger swells, loop rolls, manual skips) must be **beat-quantized** by the Conductor engine so effects engage and release cleanly on musical subdivisions (1/4, 1/2, or 1-bar boundaries).
* **Mobile Memory Cap:** Decode at most **2 audio buffers** simultaneously (Deck A playing, Deck B queued). Explicitly release finished buffers on deck swap to prevent iOS Safari crashes.

---

## 2. Technical Architecture

### 2.1 Audio DSP & Tempo Engine (Off-Main-Thread)
* **Web Audio API + Custom `AudioWorklet` Graph:** Custom real-time DSP nodes (3-band isolator EQ, stereo modulated flanger, beat-repeat stutter/loop roll buffer, tape-stop pitch brake) run inside `AudioWorkletProcessor` scripts on the audio rendering thread.
* **Pitch-Locked Polyphonic Time-Stretching:** Integrate **`signalsmith-stretch` (WASM + AudioWorklet)** to dynamically match Deck B's BPM to Deck A without altering pitch. Use dynamic buffer streaming (`addBuffers` / `dropBuffers`) to minimize RAM usage.
* **Client-Side + Cached Beat-Grid Analysis:**
  * *In-browser fallback (for drag-and-drop files):* Run BPM and onset detection (`web-audio-beat-detector` or Essentia.js WASM) inside a **Web Worker** (`BeatAnalyzer.worker.ts`).
  * *Pre-computed JSON cache:* Both `public/demo-manifest.json` and the Mac Bridge's `bpm-cache.json` store pre-calculated BPM, first-downbeat offset (seconds), and LUFS normalization gain so decks lock in instantaneously.

### 2.2 Audio Signal Chain
```text
[Deck A Buffer] ──► [Signalsmith Stretch WASM] ──► [3-Band Isolator EQ] ──┐
                                                                           ├──► [Equal-Power Crossfader]
[Deck B Buffer] ──► [Signalsmith Stretch WASM] ──► [3-Band Isolator EQ] ──┘              │
                                                                                         ▼
                                                                          [DJ Bi-Polar Filter (LPF/HPF)]
                                                                                         │
                                                                                         ▼
                                                                          [AudioWorklet Flanger + Stutter]
                                                                                         │
                                                                                         ▼
                                                                          [Master Limiter (-0.5 dBFS)]
                                                                                         │
                                                                                         ▼
                                                                               [Audio Destination]
```

### 2.3 The Autonomous DJ Conductor (`AutoDJConductor.ts`)
A deterministic TypeScript state machine orchestrating `Deck A` and `Deck B`:

1. **`IDLE` / `ANALYZING`:** Loads Deck A and applies ReplayGain/LUFS loudness normalization.
2. **`CRUISING`:** Tracks playhead against 4/8/16-bar phrase boundaries; pre-loads Deck B into RAM 30 seconds before the outro trigger point.
3. **`PHASE_LOCKING`:** Computes target BPM ratio (clamped safely to ±10%; uses half-time/double-time matching when tracks are near 2x tempo, e.g., 70 BPM ↔ 140 BPM) and schedules Deck B's start time on the exact next downbeat via `AudioContext.currentTime`.
4. **`TRANSITIONING`:** Executes one of three selectable transition curves over 8 or 16 bars:
   * **Hypnotic Blend:** Equal-power crossfade + bass-swap EQ (cuts Deck A low-end on bar 5 as Deck B bass enters).
   * **Filter Sweep & Drop:** High-pass sweep + rising flanger feedback on Deck A, releasing into Deck B's downbeat.
   * **Vinyl / Glitch Cut:** Automated beat-repeat roll (1 → 1/2 → 1/4 → 1/8) or tape-stop deceleration into Deck B.
5. **`DECK_SWAP`:** Disposes finished Deck A buffers (`dropBuffers()`) and queues the next track.

### 2.4 Frontend & Mobile-First PWA Stack
* **Stack:** **Vite + TypeScript + Svelte 5** (or Vanilla TS with lightweight reactive state).
* **Minimal UI (Visuals Deferred):** Clean dark-mode OLED interface (`#08080A`), high-contrast typography, tactile XY touch pad (CSS/SVG grid with pointer coordinates, no heavy WebGPU/Canvas shaders yet), and a simple progress bar.
* **iPhone PWA Optimization:**
  * `public/manifest.webmanifest` (`display: "standalone"`, app icons, theme color `#08080A`).
  * **Screen Wake Lock API (`navigator.wakeLock`):** Keeps the iPhone screen awake during active playback so iOS does not suspend `AudioContext`.
  * **Touch Ergonomics:** `touch-action: none`, pointer capture, and `env(safe-area-inset-*)` padding for thumb-reachable controls.

### 2.5 Local Mac Bridge & 20 GB Crate Ingestion (`local-bridge/`)
* **Runtime:** Lightweight local **Node.js / Bun + Hono (or Express)** daemon running on macOS.
* **Storage Cap & Format Policy (20 GB Max):**
  * Root directory: `~/DJ-Crates/<Playlist-Name>/` (subfolders map 1:1 to playlists).
  * Preferred format: **Ogg Opus (`.ogg`, ~128–160 kbps)** (~4–5 MB/track → ~4,000–5,000 tracks in 20 GB) or **AAC (`.m4a`, 256 kbps)** for older iOS compatibility.
  * **Quota Guard:** Server calculates total `~/DJ-Crates/` disk usage and exposes a usage meter (`X.X GB / 20.0 GB`) via `/api/status`, warning before exceeding 20 GB.
* **Audio Streaming:** HTTP `206 Partial Content` range requests with CORS headers for private tailnet origins.
* **Local Playlist Converter & Downloader:**
  * CLI (`npm run sync -- <playlist-url> <crate-name>`) and local Studio-Mode endpoint wrapping `yt-dlp` + `ffmpeg`.
  * Maintains a `.download-archive.txt` per crate folder to skip duplicates, embeds metadata, and updates `bpm-cache.json`.
* **Zero-Cost Remote Mobile Access:** **Tailscale Personal** (`tailscale serve <port>`) provides a private `https://<mac-name>.<tailnet>.ts.net` URL with valid TLS for iPhone PWA installation.

---

## 3. Functional Requirements & Acceptance Criteria

| ID | Feature | Priority | Acceptance Criteria |
| :--- | :--- | :--- | :--- |
| **FR-01** | **One-Click Portfolio Launch** | P0 | Clicking "Start Set" on GitHub Pages unlocks `AudioContext`, starts Deck A in <1.5s, and displays live BPM/track HUD. |
| **FR-02** | **Autonomous Beat-Matched Mixing** | P0 | Conductor syncs BPM, aligns downbeats, and completes 8- or 16-bar transitions without clipping or silence gaps. |
| **FR-03** | **Interactive XY FX Pad** | P0 | Dragging X sweeps resonant LPF (left) / HPF (right); dragging Y modulates flanger depth & feedback. Releasing smoothly returns to neutral on the next 1/4 beat (with optional "Latch" toggle). |
| **FR-04** | **Build & Drop Trigger** | P0 | Holding a single button runs progressive beat-repeat rolls (1 → 1/2 → 1/4 → 1/8) + filter rise; releasing snaps cleanly onto the next downbeat or drops into Deck B. |
| **FR-05** | **Dual-Source Crate Browser** | P0 | Shows bundled CC demo set + local file/folder picker in Portfolio Mode; switches automatically to Mac `~/DJ-Crates/` folders when Mac Bridge is detected. |
| **FR-06** | **Local Playlist Sync & Converter** | P1 | Local CLI and Studio-Mode drawer convert playlists to `.ogg`/`.m4a`, skip duplicates, update `bpm-cache.json`, and enforce the 20 GB soft cap. |
| **FR-07** | **Transition Presets & Manual Override** | P1 | Users can toggle between *Hypnotic Blend*, *Filter Sweep*, and *Vinyl/Glitch* modes, and tap "Mix Next" quantized to the next 4-bar phrase. |
| **FR-08** | **Mobile iPhone PWA** | P0 | Responsive portrait layout with safe-area insets, Wake Lock active, explicit tap-to-start audio unlock, and max 2 decoded buffers in memory. |

---

## 4. UI Specification (Minimal / Audio-First)

* **Viewport (`100dvh`, no scroll):** Clean dark surface centered around the interactive **XY FX Pad** (CSS/SVG coordinate grid with live crosshair + parameter readouts).
* **Top Telemetry Bar:** Active Deck A / Deck B titles, synced BPM readout (`124.0 BPM • LOCKED`), dual-track progress bar showing the upcoming mix window, and Mode badge (`DEMO` vs `MAC STUDIO`).
* **Bottom Performance Dock (Thumb Zone):**
  * Left: **Crate Drawer Toggle** (slides up over bottom 60%; tap any track to "Queue Next").
  * Center: **Hold-to-Build & Drop** button + **"Mix Next"** button.
  * Right: **Transition Preset** pill (`Blend` / `Sweep` / `Glitch`) + **FX Latch** toggle.
* **Desktop Expansion:** Collapsible left Crate Sidebar + keyboard shortcuts (`Space` Play/Pause, `N` Mix Next, `1–3` Transition Modes, `Shift` Hold Build).

---

## 5. Repository Structure

```text
caffeine-dj/
├── .github/workflows/deploy.yml   # Automated Vite build → GitHub Pages deploy
├── public/
│   ├── demo-tracks/               # 4–5 CC BY / CC0 tracks (<15 MB total)
│   ├── demo-manifest.json         # Pre-computed BPM, beat offsets, credits
│   └── manifest.webmanifest       # PWA metadata & icons
├── src/
│   ├── audio/
│   │   ├── worklets/              # Custom AudioWorklet DSP (flanger, stutter, isolator)
│   │   ├── StretchDeck.ts         # Signalsmith Stretch WASM wrapper
│   │   ├── BeatAnalyzer.worker.ts # Client-side BPM/onset Web Worker
│   │   └── AutoDJConductor.ts     # Phrase-locked transition state machine
│   ├── sources/
│   │   ├── SourceAdapter.ts       # Unified interface (Demo, Local Drop, Mac Bridge)
│   │   └── MacBridgeClient.ts     # Tailscale/localhost API connector
│   ├── ui/                        # Minimal HUD, XY touch pad, Crate Drawer
│   └── main.ts
├── local-bridge/                  # Personal Mac-only server & yt-dlp sync CLI (never deployed)
│   ├── server.ts                  # Scans ~/DJ-Crates/, streams audio, caches BPM
│   ├── sync-playlist.ts           # yt-dlp + ffmpeg converter + 20 GB quota checker
│   └── start-studio.sh            # Launches caffeinate -i + server + tailscale serve
├── CREDITS.md                     # CC attribution for all portfolio demo tracks
├── PRD.md                         # This document
└── .gitignore                     # Strictly ignores local-crates/, bpm-cache.json, *.mp3/ogg/m4a outside demo-tracks/
```

---

## 6. Autonomous Execution Roadmap

### Phase 1 — Core Audio Engine & GitHub Pages MVP
* Initialize Vite + TypeScript repo (`caffeine-dj`) and GitHub Actions deployment workflow to GitHub Pages.
* Implement `StretchDeck.ts` (Signalsmith Stretch WASM), equal-power crossfader, master brickwall limiter (`-0.5 dBFS`), and `AudioWorklet` flanger + bi-polar DJ filter.
* Bundle 4 CC BY/CC0 demo tracks in `public/demo-tracks/` with `demo-manifest.json` and `CREDITS.md`.

### Phase 2 — Autonomous Conductor & Minimal Touch UI
* Implement `AutoDJConductor.ts` (phrase-locked scheduling, ±10% / half-time BPM matching, 3 transition presets, 2-buffer memory cleanup).
* Build `BeatAnalyzer.worker.ts` for client-side drag-and-drop local files.
* Build the minimal dark-mode UI: Top Telemetry Bar, interactive XY FX Pad, Build & Drop trigger, Crate Drawer, and iPhone PWA support (`manifest.webmanifest`, Wake Lock API).

### Phase 3 — Local Mac Bridge & 20 GB Playlist Sync
* Build `local-bridge/server.ts` to scan `~/DJ-Crates/`, stream audio with HTTP 206 range support, cache BPMs in `bpm-cache.json`, and report 20 GB quota usage.
* Build `local-bridge/sync-playlist.ts` (`yt-dlp` + `ffmpeg` to `.ogg`/`.m4a` with `.download-archive.txt` deduplication).
* Create `local-bridge/start-studio.sh` (`caffeinate -i` + server + `tailscale serve`).

### Phase 4 — Portfolio Launch
* Add Open Graph metadata to `index.html` and verify live GitHub Pages deployment on desktop and iPhone Safari.
* Link live `caffeine-dj` GitHub Pages URL and engineering case study from personal website.

---

## 7. Next Steps (Deferred to Future Phase)

### Phase 5 — Generative Audio-Reactive Visuals (Out of Scope for Initial Build)
* **WebGPU Renderer (`WebGPUStage.ts`):** WGSL compute/fragment shaders driven by 64-bin FFT bands, RMS energy, beat-phase progress, and XY pad touch coordinates.
* **Fallback Renderer (`CanvasFallback.ts`):** Automatic fallback to WebGL2 / HTML5 Canvas 2D for devices without WebGPU.
* **Lock-Free Telemetry:** Stream FFT and beat-phase data into a reusable `Float32Array` uniform buffer decoupled from the audio thread.