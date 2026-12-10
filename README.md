# braendle.tech

Portfolio of Ben Brändle, fullstack developer in Zürich.

A single swarm of about 130,000 particles walks beside the text and turns into whatever the
chapter is about: a face, a brain, a katana, a neural net, a galaxy, a black hole. Between
chapters it dissolves and flies on. German under `/de/`, English under `/en/`.

## Stack

- [Astro](https://astro.build) (static output, view transitions)
- [Three.js](https://threejs.org) with custom shaders for the particle engine
- [GSAP](https://gsap.com) as the single clock, [Lenis](https://lenis.darkroom.engineering) for scrolling
- Music and sound effects synthesized in the browser (Web Audio, no audio files)
- Contact form as a Cloudflare Pages Function, sent with [Resend](https://resend.com)

## Getting started

Requires Node 22 or newer. The checks use Playwright (`npx playwright install chromium` once).

```sh
npm install
npm run dev       # http://localhost:4324
npm run build     # static site in dist/
npm run preview   # serve dist/ on http://localhost:4404
npm run check     # type check
npm test          # back/forward navigation check against the dev server (Playwright)
```

## Structure

| Path | Content |
|---|---|
| `src/pages/`, `src/views/` | Routes and page views: home, project pages, summary, 404 |
| `src/data/site.ts`, `src/data/story.ts` | All text in German and English, projects, tools |
| `src/swarm/` | Particle engine: stage, swarm, shaders, figure loading, post-processing |
| `src/motion/` | What drives the swarm on the page: scroll, chapters, pointer, black hole |
| `src/sound/` | Generative music and interface sounds |
| `src/engine/` | Page lifecycle with Astro view transitions, scroll, reveal |
| `src/styles/` | Design tokens and styles |
| `public/figures/` | The figures as binary point clouds (`.swm`, 32k and 131k points), listed in `figures.json` |
| `public/stills/` | Rendered stills of every figure, used without WebGL, with reduced motion and while loading |
| `functions/api/contact.ts` | Contact form endpoint |

## Contact form

The endpoint needs these settings in the Cloudflare Pages project:

| Name | Kind |
|---|---|
| `RESEND_API_KEY` | secret |
| `CONTACT_TO` | variable, recipient address |
| `CONTACT_FROM` | variable, optional sender address |
| `CONTACT_RATE_LIMIT` | KV namespace binding |

Without them the form answers with an error; the rest of the site works.

## Stills

After changing a figure or its size on the page, render the stills, the link preview and the
touch icon again:

```sh
npm run build && npm run preview   # in one terminal
npm run stills                     # in another
```

## License

© Ben Brändle. All rights reserved. The code is public to read; texts, images and figures may
not be reused.
