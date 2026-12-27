# Contributing to Lull

Thanks for helping. Lull is small on purpose, so it is a friendly codebase for a first pull request.

## What fits

Lull is a reader: calm, private, static. Fixes, accessibility work, better EPUB and Markdown support and typography improvements are very welcome.

These don't fit: accounts, analytics, ads, a required backend, or turning it into an editor. For anything large, open an issue first so we can agree on it before you spend the time.

## Setup

You need Node.js 22.

```bash
npm install
npm run dev
```

## Where things live

| Path | What it does |
|------|--------------|
| `src/App.jsx` | The app: library, reader, panels |
| `src/Book3D.jsx` | The 3D book viewer |
| `src/lib/epub.js` | EPUB parsing and lazy chapter loading |
| `src/lib/markdown.js` | Markdown rendering and extensions |
| `src/lib/highlight.js` | Highlights |
| `scripts/build-manifest.mjs` | Builds the library index and sitemap |

`design/` is the original prototype and is not part of the build.

## Pull requests

1. Fork and branch from `main`.
2. Keep each pull request to one change.
3. Run `npm run build`. There is no test suite yet, so also try your change in the browser, on a narrow screen too if it touches layout.
4. Include before and after screenshots for visual changes.

Running a build updates the date in `public/sitemap.xml`. Leave that out of your commit.

Only add `.epub` or other content you wrote yourself or that is clearly free to redistribute.
