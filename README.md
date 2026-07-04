# Lull

A quiet markdown reader that picks up where you left off. Sepia by default, tunable text size and line width, per-piece reading progress — all stored locally in the browser.

Built as a single static React app (Vite). **No server, no database, no runtime fetches** — the blogs are compiled into the bundle.

## Content

Two sources:

- **Blogs** — every markdown file in [`blogs/`](blogs/) is bundled into the app at build time via `import.meta.glob` (see [src/blogs.js](src/blogs.js)). Add a post by dropping a `.md` / `.markdown` / `.txt` file in `blogs/` and rebuilding.
- **Your files** — anything you paste or upload in the app, kept only in your browser's `localStorage`.

Title resolution, in order: `title:` in optional YAML frontmatter → first `#` heading → first short line → humanized filename. Optional frontmatter keys: `title`, `excerpt`, `date`.

## Develop

```bash
npm install
npm run dev      # http://localhost:5173
```

## Build & preview

```bash
npm run build    # outputs static files to dist/
npm run preview  # serve the production build locally
```

## Deploy (Netlify)

[`netlify.toml`](netlify.toml) is set up:

- **Build command:** `npm run build`
- **Publish directory:** `dist`

Connect the repo in Netlify and deploy. Because `dist/` is a plain static bundle, it hosts anywhere — GitHub Pages, S3/CloudFront, nginx, etc. (`vite.config.js` uses a relative `base`, so sub-path hosting works too.)

## Design reference

The original design prototype lives in [`design/`](design/) (`Reader.dc.html` + `support.js`). It's kept for reference only and is not part of the build.
