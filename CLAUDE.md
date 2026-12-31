# caffeine-dj

A browser DJ that mixes any playlist by itself, for people who have never touched DJ gear. One
codebase, two modes: a public demo on GitHub Pages, and the owner's Mac serving their own library to
their phone.

Done means: the owner runs one command on their Mac to download a playlist, the demo is live on GitHub
Pages, and their personal website has a project and a post about it.

## Read first

- `PRD.md` is the original brief. `docs/decisions.md` corrects it: where they disagree, the decision
  wins. Record your own changes of direction there, with the reason. The owner has asked for creative
  judgement in service of the best result, so propose better ideas instead of following the brief
  literally.
- `docs/influences.md` is the owner's taste in music and `docs/producer.md` their ideas for making new songs. Read them
  before you choose sounds, genres or shapes. They are ideas and not decisions.
- Before you make, change or check a song, a sketch or loops for the owner, load the `producer` skill. It holds what they
  loved and turned down, and the faults that come back. For a sketch its reading list takes the place of
  `docs/influences.md` and `docs/producer.md`. Write each new verdict there in the same turn, in their words with the date.
  The skill is a private repository of its own, a submodule at `.claude/skills/producer`: commit and push it there first, then the new pointer here.
  Decisions about new songs go into its `references/decisions.md`, not into `docs/`.
- The skills in `.claude/skills/` hold what has been verified for each area. Load the matching one
  before you work there, and correct it when you learn it is wrong.

## Commands

| Command                                      | Does                                                                                     |
| -------------------------------------------- | ---------------------------------------------------------------------------------------- |
| `npm run dev`                                | Dev server                                                                               |
| `npm run check`                              | Format, types, layers, unit tests, build, guardrails. Must pass before every commit      |
| `npm run e2e`                                | Browser tests against the build, served like GitHub Pages                                |
| `npm run format`                             | Fix formatting                                                                           |
| `npm run render-set -- <file>`               | Play the real demo set into a WAV and list its mixes                                     |
| `npm run score-analyser -- <file>`           | Score the beat analyser on songs whose answers are known                                 |
| `npm run score-drift -- <cache>`             | Score the beat maps on songs of the library that are made to drift like a band           |
| `npm run score-set -- <cache>`               | Play simulated nights on a real library and score what the DJ decides                    |
| `npm run score-mixes -- <cache> <folder>`    | Render real pairs of a library and measure how their mixes are heard                     |
| `npm run score-jam -- <pack.json>`           | Play simulated evenings of the live Remixer and check that they differ and break no rule |
| `npm run render-jam -- <pack folder> <file>` | Play an evening of the live Remixer into a WAV and measure it                            |
| `npm run render-video -- <sketch> <file>`    | Draw a sketch of the Producer as a music video: the figure plays its notes               |
| `node scripts/listen.ts <file>`              | Measure audio and draw its spectrogram                                                   |

If `node_modules` is missing or older than `package-lock.json`, run `npm ci --ignore-scripts`.

## Rules that do not bend

- No audio in git except the demo songs in `public/demo-tracks/`, the loops of the demo's Remixer in
  `public/demo-pads/` and the six recordings of our own band in `public/kits/`. Each demo song has a Creative Commons
  licence that allows changes (`scripts/licenses.ts`) from whoever made it, and a credit in `CREDITS.md`. The band is
  made only from sounds under CC0, and they are credited there too.
- Nothing made with a voice or a loop of the library goes into git or the demo, with one exception by the owner on
  2026-12-31: the loops of our own songs in `public/demo-pads/` may hold short bits of a voice, cut and changed, and
  never a whole line. None of our own drums go in either, see `docs/decisions.md`.
- A sketch may go into a video as a remix, only when the owner chooses it and puts it online themselves, with the song
  and its artist named. Lyrics are written nowhere. Sketches live in `~/DJ-Packs/producer/`, outside this repo.
- The downloader lives only in `local-bridge/` and runs only on the owner's Mac: never on GitHub
  Pages, in GitHub Actions or in a cloud session.
- At most two decoded tracks in memory.
- Hosting costs nothing.
- Commits carry no `Co-Authored-By` line.

## Working here

- Shared code has one home: `src/core/lib/` for pure helpers, `shared/` for Node ones. Look there
  before writing a helper. The `architecture` skill has the list and the layer rules.
- You cannot hear. Never say a mix sounds good; measure it with the `listen` skill and give numbers.
- A cloud session cannot test an iPhone or a Mac. Say what is untested and give the owner a short list
  to try.

## Working with agents

Each agent in `.claude/agents/` edits only its own files, so they can run at the same time:

- `core-engineer`: `src/core` except `src/core/dsp`, and `src/app`
- `audio-engineer`: `src/audio`, `src/core/dsp` and `tests/e2e/audio`
- `ui-engineer`: `src/ui`, `src/sources`, `src/platform`, `index.html`, and the web app manifest, icons, fonts
  and `api/` in `public/`
- `bridge-engineer`: `local-bridge`
- `producer`: one sketch or one set of loops, in its own folder under `~/DJ-Packs/producer/`. Its prompt needs only the voice, the
  world and the wish
- main session: everything else, such as `shared/`, `scripts/`, `main.ts`, `package.json`, config files, the
  demo songs and `docs/`. An agent that needs a change there asks for it in its report.

Settle the contract first: `core-engineer` writes the port types and the transition plan shape, then the
others build against them in parallel. Give each agent its own git worktree. Run `reviewer`, which edits
nothing, before merging. Run `sound-checker`, which edits nothing either, before a sketch goes to the owner,
and again after each repair.
