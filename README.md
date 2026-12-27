<div align="center">

# Lull

**A quiet reader for EPUB, Markdown and text files that picks up where you left off.**
No account. No backend. Your files stay in your browser.

### [▶ Try it now](https://rohitdavas.github.io/lull/)

[![Deploy](https://github.com/rohitdavas/lull/actions/workflows/deploy.yml/badge.svg)](https://github.com/rohitdavas/lull/actions/workflows/deploy.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-green.svg)](LICENSE)
[![PRs welcome](https://img.shields.io/badge/PRs-welcome-brightgreen.svg)](CONTRIBUTING.md)

<img src="docs/screenshots/reader-sepia.png" alt="Lull showing an EPUB chapter in the sepia theme, with the table of contents in a sidebar" width="900">

</div>

## Why Lull

Most ways of reading a long file in a browser are either an editor, a cloud library that wants an account, or a tab full of toolbars. Lull only does the reading part: drop in a book or a note, read it in good typography, close the tab, and come back to the same line.

- **Nothing is uploaded.** Files are read and stored locally. There are no analytics and no sign-up.
- **Nothing to install.** Open the link. Add it to your home screen if you want it to behave like an app.
- **Works offline.** After the first visit, the app, the sample books and your own library open with no connection.
- **Small.** A static React app with a handful of dependencies, easy to read and to self-host.

<table>
<tr>
<td width="68%"><img src="docs/screenshots/reader-dark.png" alt="The same chapter in the dark theme"></td>
<td width="32%"><img src="docs/screenshots/reader-mobile.png" alt="Lull on a phone-sized screen"></td>
</tr>
</table>

## Features

### Reading
- **Sepia, light and dark** themes, adjustable text size and line width
- **Resume** your scroll position in every book and note, with time-left in the bottom bar
- **Table of contents** as a sidebar on desktop, a drawer on phones
- **Highlights** you can keep: saving a Markdown file writes them back as `==text==`
- **Read aloud** using your browser's own speech voices
- **Look up** a word in Merriam-Webster or Wiktionary
- **Fullscreen**, and tap-to-hide controls on phones

### Files
- **EPUB** books, read a chapter at a time. Chapters are decompressed only when you open them, so large books open quickly
- **Markdown** and plain text: open, drag and drop, or paste
- **Collections** to group what you're reading
- **Save** a copy back to disk

### Markdown
GFM (tables, task lists, strikethrough) plus callouts, footnotes, `==highlight==` and `[[wikilinks]]`, so notes from Obsidian read well.

## Run it yourself

You need [Node.js](https://nodejs.org) 22.

```bash
git clone https://github.com/rohitdavas/lull.git
cd lull
npm install
npm run dev
```

`npm run build` writes a static site to `dist/`. It uses relative paths, so you can host it anywhere.

### Publish your own reading list

Put Markdown files in [`public/blogs/`](public/blogs/) and they appear in the library, so Lull also works as a calm front end for a small blog. Run `npm run manifest` after adding a file while the dev server is running. Optional frontmatter: `title`, `excerpt`, `date`.

> Files in `public/blogs/` are trusted content: raw HTML in them is rendered as is. Don't put untrusted HTML there.

## Good to know

- Your library lives in this browser only. It does not sync, and clearing browser data erases it.
- Lull needs a connection for the first visit; after that it opens offline. New versions are picked up the next time you load it online. Looking up a word still needs a connection, and whether read aloud works offline depends on your browser's voices.

## Contributing

Bug reports, ideas and pull requests are welcome. Start with [CONTRIBUTING.md](CONTRIBUTING.md). Please follow the [Code of Conduct](CODE_OF_CONDUCT.md), and report security problems as described in [SECURITY.md](SECURITY.md).

## Support

If Lull gave you a calm hour, a ⭐ helps other readers find it. You can also [buy me a coffee](https://buymeacoffee.com/rohitdavas).

## License

[MIT](LICENSE)
