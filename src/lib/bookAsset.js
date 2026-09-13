// The "Lull cover" — a lightweight 3D-book asset generated once per book and
// cached in IndexedDB. It's just: a small cover thumbnail (the real EPUB cover,
// downscaled, or a generated typographic one for cover-less books), the cover's
// dominant colour (for spine/back/pages tinting), and a page estimate that sets
// how thick the 3D book looks. All client-side — no backend, tiny to store.

import { dominantFromImageData } from './cover.js';
import { openEpub, loadCover, estimateTextBytes } from './epub.js';
import { idbGet, idbPut, idbDel } from './idb.js';

const VERSION = 2;
const key = (id) => 'asset:' + id;

const PAGE_BYTES = 2600; // ~one printed page as XHTML markup (text + tags)
const PAGE_CHARS = 1800; // ~one page of plain markdown/text
const clampPages = (n) => Math.round(Math.min(1400, Math.max(8, n)));

// Page count → 3D thickness. Fast estimate from the best signal available:
//   EPUB      → total uncompressed size of its content docs (htmlBytes), read
//               from the zip directory without decompressing; else chapter count.
//   markdown  → its character count; a blog not yet fetched → its reading time.
export function estimatePages(post, htmlBytes = 0) {
  if (post.format === 'epub') {
    if (htmlBytes > 0) return clampPages(htmlBytes / PAGE_BYTES);
    return clampPages((post.chapters || 8) * 14);
  }
  if (post.content != null) return clampPages(post.content.length / PAGE_CHARS);
  return clampPages((post.readTimeMin || 3) * 200 / 300); // ~200 wpm read, ~300 words/page
}

// Deterministic pleasant hue from a string, for cover-less books.
function hashHue(str) {
  let h = 0;
  for (let i = 0; i < (str || '').length; i++) h = (h * 31 + str.charCodeAt(i)) & 0xffff;
  return h % 360;
}

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}

// Downscale a cover image URL → { thumb (JPEG data URL), hsl }.
async function rasterCover(url) {
  const img = await loadImage(url);
  const MAX = 240;
  const scale = Math.min(1, MAX / Math.max(img.width, img.height, 1));
  const w = Math.max(1, Math.round(img.width * scale));
  const h = Math.max(1, Math.round(img.height * scale));
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(img, 0, 0, w, h);
  let hsl = null;
  try { hsl = dominantFromImageData(ctx.getImageData(0, 0, w, h).data); } catch { /* tainted or empty */ }
  return { thumb: c.toDataURL('image/jpeg', 0.72), hsl };
}

// Wrap text to a width, returning lines (canvas has no auto-wrap).
function wrapLines(ctx, text, maxW, maxLines) {
  const words = (text || '').split(/\s+/).filter(Boolean);
  const lines = [];
  let line = '';
  for (const word of words) {
    const test = line ? line + ' ' + word : word;
    if (ctx.measureText(test).width > maxW && line) { lines.push(line); line = word; }
    else line = test;
    if (lines.length >= maxLines) break;
  }
  if (line && lines.length < maxLines) lines.push(line);
  if (words.length && lines.length === maxLines) lines[maxLines - 1] = lines[maxLines - 1].replace(/\s+\S*$/, '') + '…';
  return lines;
}

// Draw a typographic cover for books with no embedded cover (like Calibre).
function generatedCover(title, author, hsl) {
  const W = 300, H = 450;
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const ctx = c.getContext('2d');
  const hue = hsl ? Math.round(hsl.h) : hashHue(title);
  const sat = hsl ? Math.round(Math.min(0.55, Math.max(0.3, hsl.s)) * 100) : 42;
  // Deep, calm background with a soft vertical sheen.
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, `hsl(${hue} ${sat}% 32%)`);
  g.addColorStop(1, `hsl(${hue} ${sat}% 22%)`);
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  // Hairline frame.
  ctx.strokeStyle = 'rgba(255,255,255,.16)'; ctx.lineWidth = 2;
  ctx.strokeRect(16, 16, W - 32, H - 32);
  // Title.
  ctx.fillStyle = 'rgba(255,255,255,.94)';
  ctx.textAlign = 'center';
  ctx.font = '600 30px Georgia, "Times New Roman", serif';
  const lines = wrapLines(ctx, title || 'Untitled', W - 68, 5);
  let y = H / 2 - (lines.length - 1) * 20 - 10;
  for (const ln of lines) { ctx.fillText(ln, W / 2, y); y += 40; }
  // Author.
  if (author) {
    ctx.fillStyle = 'rgba(255,255,255,.62)';
    ctx.font = 'italic 17px Georgia, serif';
    wrapLines(ctx, author, W - 80, 1).forEach((ln) => ctx.fillText(ln, W / 2, H - 54));
  }
  return c.toDataURL('image/jpeg', 0.82);
}

// Build (or load from cache) a book's asset. `getBlob(post)` returns the EPUB
// Blob (sample or user copy); only called for EPUBs that need a cover.
export async function buildAsset(post, getBlob) {
  try {
    const cached = await idbGet(key(post.id));
    if (cached && cached.v === VERSION) return cached;
  } catch { /* fall through to build */ }

  let thumb = null, hsl = null, htmlBytes = 0;
  if (post.format === 'epub') {
    try {
      const blob = await getBlob(post);
      const u8 = new Uint8Array(await blob.arrayBuffer());
      htmlBytes = estimateTextBytes(u8); // fast length proxy, no decompression
      const book = openEpub(u8);
      if (book.coverPath) {
        const url = loadCover(u8, book.coverPath);
        if (url) { const r = await rasterCover(url); URL.revokeObjectURL(url); thumb = r.thumb; hsl = r.hsl; }
      }
    } catch { /* no readable cover — fall back to generated */ }
  }
  if (!thumb) { thumb = generatedCover(post.title, post.author, hsl); if (!hsl) hsl = { h: hashHue(post.title), s: 0.42, l: 0.3 }; }

  const asset = { v: VERSION, thumb, hsl, pages: estimatePages(post, htmlBytes), generated: post.format !== 'epub' || !hsl };
  try { await idbPut(key(post.id), asset); } catch { /* over quota / private mode — still usable in memory */ }
  return { ...asset, built: true }; // `built` is transient (not persisted) — marks fresh work
}

export const deleteAsset = (id) => idbDel(key(id)).catch(() => {});
