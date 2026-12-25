# caffeine-dj

A DJ in a web page. Pick a mood, and it mixes the songs for it by itself, on the beat, for people who have
never touched DJ gear.

**[Play the demo](https://diegosalazarco.github.io/caffeine-dj/)**

Pick a mood, such as Heavy, Hacker or Melancholic, or just press Start. About a minute later the next song comes in
on the beat and the first one leaves. Tap another mood at any time, and the set turns that way within seconds. You can
also bend the sound with the pad, hold a button to build up to a drop, or press Mix Next.

It needs an up-to-date browser, and on an iPhone iOS 18.4 or later.

## Your own music

The demo has twelve songs. On a Mac, one command downloads a playlist to a folder of yours and another
opens the app with it, also on your phone. The Mac listens to every song and sorts it into moods, such as Heavy,
Training or Melancholic. Pick one or more, press Start, and it mixes from all your playlists at once.

[local-bridge/README.md](local-bridge/README.md) takes you through it. Only download what you have the right to.

## Run it

You need Node 22.18 or later, and ffmpeg for the tests.

```bash
npm ci --ignore-scripts
npm run dev
```

`npm run check` runs everything a change has to pass, and `npm run e2e` tries the finished build in a
browser.

## How it is built

The part that decides when and how to mix is pure code: it gets the time and the state of the set, and
returns a plan as data. The sound engine plays the plan, and the interface shows it.

| Folder         | Does                                                        |
| -------------- | ----------------------------------------------------------- |
| `src/core`     | Tempo, beats, keys, transitions, and when to mix            |
| `src/app`      | Runs a set: what plays next, loading, retries               |
| `src/audio`    | Turns plans into sound with Web Audio                       |
| `src/ui`       | The interface, in Svelte                                    |
| `src/sources`  | Where songs come from                                       |
| `src/platform` | Lock screen, wake lock, calls                               |
| `local-bridge` | The Mac side: playlist downloads and the library server     |
| `.claude`      | The instructions and roles of the AI agents that built this |

[docs/decisions.md](docs/decisions.md) lists where the result differs from the [first brief](PRD.md), and why.
[docs/influences.md](docs/influences.md) and [docs/producer.md](docs/producer.md) hold the taste behind it and ideas for what comes next.

## Music

[CREDITS.md](CREDITS.md) lists the songs of the demo and who made them.
