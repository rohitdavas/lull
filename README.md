# Lull

A quiet markdown reader that picks up where you left off. Sepia by default, tunable text size and line width, per-piece reading progress — all stored locally in the browser.

Built as a single static React app (Vite). No backend and no database — blogs are plain static files fetched at runtime.

## How content works

Two sources:

- **Blogs** — markdown files in [`public/blogs/`](public/blogs/), served as static files at `/blogs/*`. A build step scans the folder and writes `public/blogs/manifest.json` (the index the library reads). Each post's markdown is **fetched on demand** when opened, then cached in memory.
- **Your files** — anything you paste or upload in the app, kept only in your browser's `localStorage`.

Because blogs are fetched at runtime (not bundled), you can update a post's content on the server without rebuilding the app. Adding a *new* post only needs the manifest regenerated (`npm run manifest`) so the library knows it exists.

### Lazy rendering

Opening a post doesn't wait for the whole document to parse. [src/lib/markdown.js](src/lib/markdown.js) splits the markdown into blocks, renders the first screenful synchronously, then streams the rest in during idle time — so you start reading immediately. The table of contents and your saved scroll position fill in as it streams.

### Titles

Resolution order: `title:` in optional YAML frontmatter → first `#` heading → first short line → humanized filename. To control a title explicitly, add frontmatter:

```markdown
---
title: The Myth of Sisyphus — A Reader's Companion
date: 2026-06-01
---
```

> Note: blog markdown is treated as trusted, first-party content and rendered as-is (raw HTML passes through). Don't drop untrusted third-party HTML into `public/blogs/`.

## Develop

```bash
npm install
npm run dev      # regenerates the manifest, then starts Vite (http://localhost:5173)
```

## Build & preview

```bash
npm run build    # regenerates the manifest, outputs static files to dist/
npm run preview  # serve the production build locally
```

## Deploy (Netlify)

[`netlify.toml`](netlify.toml): build command `npm run build`, publish directory `dist`. Connect the repo and deploy. The static `dist/` bundle also hosts fine on GitHub Pages, S3/CloudFront, nginx, etc. (`vite.config.js` uses a relative `base`, so sub-path hosting works.)

## Design reference

The original design prototype lives in [`design/`](design/) (`Reader.dc.html` + `support.js`), kept for reference only — not part of the build.
