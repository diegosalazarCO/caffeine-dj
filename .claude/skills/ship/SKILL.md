---
name: ship
description: Publish caffeine-dj to GitHub Pages and present it on the owner's personal website (diegosalazar.com.co) as a portfolio project and a blog post. Use for the deploy workflow, Open Graph tags, launch checks, the case study, or any mention of the portfolio, the post, going live or releasing.
---

# Ship

Two public surfaces, in this order: the live app at `https://diegosalazarco.github.io/caffeine-dj/`,
then the entry on the website that links to it. Do not publish the entry before the link works.

Merging to `main` and publishing the website post both put something in front of the public. Prepare
everything, then ask the owner before either one.

## 1. GitHub Pages

The workflow is `.github/workflows/deploy.yml`. Write it on the pattern the owner's website already
uses (`actions/checkout`, `actions/setup-node` with `cache: npm`, `upload-pages-artifact`,
`deploy-pages`, permissions `contents: read`, `pages: write`, `id-token: write`), with these
differences:

- It triggers on pushes to `main`. The website uses `master`; do not copy that.
- The website still pins old action versions. In December 2026 the current majors were `checkout@v7`,
  `setup-node@v7`, `upload-pages-artifact@v5` and `deploy-pages@v5`; check again with
  `git ls-remote --tags https://github.com/actions/<name>`.
- It installs with `npm ci --ignore-scripts` and runs `npm run check:site` before uploading `dist`, so a
  broken guardrail blocks the deploy. That is `npm run check` without the tests of `local-bridge`, which
  belong to the owner's Mac.
- No bridge or downloader step, ever. `npm run guard` fails the build if a workflow mentions one.

Once per repository, the owner sets **Settings > Pages > Source** to **GitHub Actions**. The API for
that is closed to cloud sessions, so ask them, and expect the first deploy to fail until it is done.

Pages is a plain file server: no custom headers and no server code. The site lives under
`/caffeine-dj/`, so every URL in the app is relative (`base: './'`). `npm run e2e` serves the build
under that path to catch absolute ones.

## 2. Launch checks

Run these against the live URL, not the local build:

- The page loads with no console errors, and "Start Set" plays within the time in FR-01.
- Every demo track plays, and `CREDITS.md` is reachable from the interface.
- `og:title`, `og:description`, `og:image` (absolute URL, 1200x630) and `og:url` are present.
- Nothing requests `localhost`, a tailnet host or a third-party domain.
- iPhone Safari, checked by the owner: add to Home Screen, sound with the silent switch on, lock and
  unlock mid-mix. A cloud session cannot test this, so hand over a short checklist and wait for the
  answer.

## 3. The website entry

The website is the repository `diegosalazarCO/diegosalazar.com.co` (Astro, default branch `master`).
Attach it to the session with push access first. Read its `README.md`, `src/content.config.ts` and
`.github/pull_request_template.md`: they win over the summary here if they have changed.

**Project**: `src/content/portfolio/caffeine-dj.md`

```yaml
---
title: 'caffeine-dj'
summary: 'One sentence a non-DJ understands.'
role: 'Founder, Developer'
category: 'AI Product' # each word becomes a filter button, so reuse existing words
tags: ['Web Audio', 'TypeScript', 'Product']
date: 2026-12-22 # the launch date
link: 'https://diegosalazarco.github.io/caffeine-dj/'
linkLabel: 'Live demo'
heroImage: '../../assets/portfolio/caffeine-dj.jpg'
order: 1.5 # lower is earlier; decimals slot in without renumbering the others
---
```

Body: one short paragraph on what it does, then "Key architectural concepts:" with three bolded points,
like `antezala.md`. The hero image goes in `src/assets/portfolio/`, at least 1200 px wide.

**Post**: `src/content/blog/caffeine-dj.md`, with `title`, `date`, `categories`, `tags`, `heroImage`
in `src/assets/blog/caffeine-dj/` and `layout: standard`. Older posts such as `how-arc-works.md` set
the voice: plain, specific, first the thing you can do with it, then how it works, and honest about
what is simulated or unfinished. Take the engineering story from `docs/decisions.md`: each entry there
is a problem, what was tried, and the measured result.

Never embed or link the owner's own library, a crate listing or the tailnet address. The Mac side can
be described, not shown with its contents.

Before opening the pull request, run `npm ci` and `npm run build` in the website repo, look at both new
pages at desktop and phone widths, and fill in that repo's pull request template.
