# Lull

A quiet, distraction-free markdown reader that picks up where you left off. Sepia by default, tunable text, per-piece reading progress — all stored locally in the browser.

Built as a single static React app (Vite). No backend, no database, no account. **Your files are your own — nothing is uploaded, and you don't need an internet connection to read files you've added.**

## Support & monetization

Lull is free. There's a gentle **♥ Support** button (and a "you finished — support?" nudge) that links to whatever donation platforms you configure in [`src/support.js`](src/support.js) (Buy Me a Coffee, Ko-fi, GitHub Sponsors, Stripe). Supporters can unlock a few bonus reading themes with a code — honor-based and client-side, in keeping with "no accounts, no tracking." The full plan for reaching ~€500/mo (donations, memberships, affiliate, a future sync subscription) is in [MONETIZATION.md](MONETIZATION.md). Nothing is enabled until you add your own links.

## Content

Two sources:

- **Blogs** — markdown files in [`public/blogs/`](public/blogs/), served as static files at `/blogs/*`. A build step writes `public/blogs/manifest.json` (the index the library reads); each post is fetched on demand when opened and cached. Update a post's content on the server without rebuilding; adding a *new* post needs the manifest regenerated (`npm run manifest`).
- **Your files** — Markdown/text you open, drop, paste, or upload (kept in `localStorage`), and **EPUB books** you open (the `.epub` is stored in IndexedDB; only small metadata sits in `localStorage`).

### EPUB

Open a `.epub` like any other file and read it **a chapter at a time**. Lull reads the package (title, author, reading order) and the book's own table of contents, then renders each chapter through the same pipeline in **reader mode** — the book's CSS is dropped so it takes on Lull's typography, theme, text size and line width. The contents list is the book's chapters; **‹ ›** (and the TOC) move between them. Highlighting and read-aloud work per chapter (read-aloud rolls on to the next chapter automatically); **Save** hands back the original `.epub`. Your place — chapter and scroll position — is remembered.

Large books stay fast because loading is **lazy**: the raw `.epub` is kept compressed in IndexedDB, opening only decompresses the tiny structure files, and reading a chapter only decompresses *that* chapter (and its images). Fonts/CSS/media are never decompressed. A 20-chapter, multi-MB book opens in tens of milliseconds and jumping to any chapter is just as quick. Whenever something does take a moment, a spinner / loading bar shows so it never looks hung.

(Highlights are stored locally per chapter and reappear on reopen; the `==…==` export applies to markdown, not EPUB.)

## Reading

- **Distraction-free.** Fullscreen toggle; on phones a tap on the text hides all chrome (tap again to restore). Installable as a PWA (`display: standalone`) so the address bar disappears.
- **Table of contents** docked as a sidebar on desktop by default (collapsible, remembered); a drawer on phones.
- **Progress + resume.** Your scroll position per piece is restored on reopen; the bottom bar shows the time of day next to time-left.
- **Lazy rendering.** The document is parsed once, then its DOM nodes stream in — the first screenful appears immediately so reading starts before the whole thing is on screen.
- **Highlighting.** Select text to get a toolbar — **Highlight** is the primary action (Apple Books / Kindle style), with **Copy** and **Look up** alongside so a plain selection isn't forced into a highlight. Tap an existing highlight for Remove / Copy / Look up. Highlights are one theme color, stored locally, and baked into the file as `==…==` when you Save — reopen the download and they're still there.
- **Look up** offers **Merriam-Webster** and **Wiktionary**; on Safari it also offers the OS-level **Look Up** (via the `dict://` scheme → the system Dictionary).
- **Read aloud.** A voice button reads the piece with the OS/browser Web Speech API, starting from the block on screen (so it resumes where you're reading), highlighting and scrolling to the current block. If the browser doesn't support speech, it says so.

## Working with files

- **Open** any markdown from disk (File System Access API, with a picker fallback).
- **Drag & drop** a `.md` / `.markdown` / `.txt` anywhere onto the window to read it.
- **Paste** text to open it; paste a file to read it directly.
- **Save** the current piece back to disk (a real "Save As…" where supported, else a download).
- **Collections** — Kindle-style folders. Create collections and add pieces to them (the 📁 button on any card); filter the library by collection.

## Markdown support

Marked + GFM (tables, task lists, strikethrough) plus common Obsidian-flavored extensions:

- Callouts — `> [!note]`, `> [!warning]`, etc. (with icons)
- Footnotes — `[^1]`
- `==highlight==`
- `[[wikilinks]]` / `[[target|alias]]` — clicking opens a library item with a matching title

Rendered output is plain semantic HTML under `<html lang>`, so browser and third-party translators work on it directly.

### Titles & frontmatter

Title resolution: `title:` in optional YAML frontmatter → first `#` heading → first short line → humanized filename. Optional frontmatter keys: `title`, `excerpt`, `date`.

> Blog markdown is treated as trusted, first-party content and rendered as-is (raw HTML passes through). Don't put untrusted third-party HTML into `public/blogs/`.

## Privacy

Everything is local. Files you add are not synced and won't follow you to another browser or device; clearing browser data erases them. Use **Save (↓)** to keep a copy on disk.

## Develop / build / deploy

```bash
npm install
npm run dev      # regenerates the manifest, then starts Vite
npm run build    # regenerates the manifest, outputs static files to dist/
npm run preview  # serve the production build locally
```

Live at **https://rohitdavas.github.io/lull/**. Every push to `main` builds and publishes `dist/` to GitHub Pages via [`.github/workflows/deploy.yml`](.github/workflows/deploy.yml). `vite.config.js` uses a relative `base`, so the bundle works under `/lull/` or on any other static host. If the address changes, update `SITE_URL` in `scripts/build-manifest.mjs`, the URLs in `index.html`, and `public/robots.txt`.

## Design reference

The original design prototype lives in [`design/`](design/) (`Reader.dc.html` + `support.js`) — reference only, not part of the build.

## License

[MIT](LICENSE)
