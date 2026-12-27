#!/usr/bin/env node
// Scans public/blogs/ and public/epubs/ and writes their manifest.json indexes
// — the app fetches these at runtime to populate the library. Static hosts
// can't list a directory, so these manifests are how the app discovers which
// posts and sample books exist. Content (markdown and .epub bytes) is fetched
// on demand when opened; nothing is bundled.
//
// Runs automatically via the `predev` / `prebuild` npm hooks; run manually with
// `node scripts/build-manifest.mjs`.

import { readdir, readFile, writeFile, stat } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, join, extname } from 'node:path';
import { unzipSync, strFromU8 } from 'fflate';
import { isFrontBackMatter } from '../src/lib/epub.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = join(__dirname, '..', 'public');
const BLOGS_DIR = join(PUBLIC_DIR, 'blogs');
const OUT = join(BLOGS_DIR, 'manifest.json');
const EPUBS_DIR = join(PUBLIC_DIR, 'epubs');
const EPUB_OUT = join(EPUBS_DIR, 'manifest.json');
const SITEMAP_OUT = join(PUBLIC_DIR, 'sitemap.xml');
const MD_EXT = new Set(['.md', '.markdown', '.txt']);

// Canonical site origin, used for the sitemap. The app has no per-post routing
// (library and reader are in-app state, not URLs), so the site is a single
// crawlable URL: the home page / reader.
const SITE_URL = 'https://rohitdavas.github.io/lull/';

function splitFrontmatter(md) {
  const m = md.match(/^﻿?---\r?\n([\s\S]*?)\r?\n---\r?\n?/);
  if (!m) return { meta: {}, body: md };
  const meta = {};
  for (const line of m[1].split(/\r?\n/)) {
    const kv = line.match(/^([A-Za-z0-9_-]+):\s*(.*)$/);
    if (kv) meta[kv[1].toLowerCase()] = kv[2].replace(/^["']|["']$/g, '').trim();
  }
  return { meta, body: md.slice(m[0].length) };
}
function stripMd(md) {
  return md
    .replace(/```[\s\S]*?```/g, '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\[![\w-]+\][+-]?/g, '')
    .replace(/\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g, (m, a, b) => b || a)
    .replace(/==/g, '')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/[#>*_`~]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}
function firstHeading(md) { const m = md.match(/^#\s+(.+)$/m); return m ? m[1].trim() : ''; }
function firstLineTitle(md) {
  for (const raw of md.split(/\r?\n/)) {
    const line = stripMd(raw).trim();
    if (line && line.length <= 100) return line;
    if (line) return line.slice(0, 90).trim() + '…';
  }
  return '';
}
function humanize(name) {
  return name.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' ').replace(/\s+/g, ' ').trim().replace(/\b\w/g, (c) => c.toUpperCase());
}
function slug(s) {
  return ((s || 'post').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 80)) || 'post';
}
function excerpt(body) { return stripMd(body.replace(/^#\s+.+$/m, '')).slice(0, 180); }
function wordCount(body) { return stripMd(body).split(/\s+/).filter(Boolean).length; }

function decodeXml(s) {
  return (s || '').replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>').replace(/&#0*39;|&apos;/g, "'").replace(/&quot;/g, '"')
    .replace(/\s+/g, ' ').trim();
}
// Resolve a path relative to another zip entry (same logic as epub.js).
function resolveP(fromFile, rel) {
  const dir = fromFile.includes('/') ? fromFile.slice(0, fromFile.lastIndexOf('/')) : '';
  const stack = dir ? dir.split('/') : [];
  for (const part of rel.replace(/^\.\//, '').split('/')) {
    if (part === '..') stack.pop();
    else if (part && part !== '.') stack.push(part);
  }
  return stack.join('/');
}

// Read title/author/section+chapter counts from an .epub without a DOM: inflate
// only the container + OPF + TOC (fflate decompresses just those) and regex them.
// `sections` = spine documents; `chapters` = real chapters (front/back matter
// excluded via the shared classifier), matching what the app computes.
function readEpubMeta(u8) {
  const container = unzipSync(u8, { filter: (f) => f.name === 'META-INF/container.xml' });
  const cx = container['META-INF/container.xml'];
  const opfPath = cx && (strFromU8(cx).match(/full-path="([^"]+)"/) || [])[1];
  if (!opfPath) return {};
  const pkg = unzipSync(u8, { filter: (f) => f.name === opfPath });
  const opf = pkg[opfPath] ? strFromU8(pkg[opfPath]) : '';
  const title = decodeXml((opf.match(/<dc:title[^>]*>([\s\S]*?)<\/dc:title>/i) || [])[1]);
  const author = decodeXml((opf.match(/<dc:creator[^>]*>([\s\S]*?)<\/dc:creator>/i) || [])[1]);
  const sections = (opf.match(/<itemref\b/gi) || []).length;

  // Gather TOC labels from the nav doc (EPUB3) or the ncx (EPUB2) to classify.
  let labels = [];
  try {
    const items = {};
    for (const m of opf.matchAll(/<item\b[^>]*>/gi)) {
      const id = (m[0].match(/\bid="([^"]+)"/) || [])[1];
      const href = (m[0].match(/\bhref="([^"]+)"/) || [])[1];
      const props = (m[0].match(/\bproperties="([^"]+)"/) || [])[1] || '';
      if (id && href) items[id] = { href, props };
    }
    let tocPath = null, isNcx = false;
    const navId = Object.keys(items).find((id) => /\bnav\b/.test(items[id].props));
    if (navId) tocPath = resolveP(opfPath, items[navId].href.split('#')[0]);
    else {
      const tocId = (opf.match(/<spine\b[^>]*\btoc="([^"]+)"/i) || [])[1];
      if (tocId && items[tocId]) { tocPath = resolveP(opfPath, items[tocId].href.split('#')[0]); isNcx = true; }
    }
    if (tocPath) {
      const tf = unzipSync(u8, { filter: (f) => f.name === tocPath });
      const doc = tf[tocPath] ? strFromU8(tf[tocPath]) : '';
      const re = isNcx ? /<navLabel>\s*<text>([\s\S]*?)<\/text>/gi : /<a\b[^>]*>([\s\S]*?)<\/a>/gi;
      for (const m of doc.matchAll(re)) labels.push(decodeXml(m[1].replace(/<[^>]+>/g, '')).replace(/\s+/g, ' ').trim());
      labels = labels.filter(Boolean);
    }
  } catch { /* best-effort — fall back to section count */ }

  let chapters = sections;
  if (labels.length) {
    const seen = new Set();
    let c = 0;
    for (const l of labels) { const k = l.toLowerCase(); if (seen.has(k)) continue; seen.add(k); if (!isFrontBackMatter(l)) c++; }
    if (c > 0) chapters = c;
  }
  return { title, author, chapters, sections };
}

async function buildEpubManifest() {
  let files = [];
  try {
    files = (await readdir(EPUBS_DIR)).filter((f) => extname(f).toLowerCase() === '.epub').sort();
  } catch {
    return; // no epubs directory — nothing to index
  }
  const books = [];
  for (const file of files) {
    const full = join(EPUBS_DIR, file);
    const [buf, info] = await Promise.all([readFile(full), stat(full)]);
    let meta = {};
    try { meta = readEpubMeta(new Uint8Array(buf)); }
    catch (e) { console.warn(`[build-manifest] could not read epub metadata for ${file}:`, e.message); }
    books.push({
      id: 'epub:' + slug(file),
      file,
      title: meta.title || humanize(file),
      author: meta.author || '',
      chapters: meta.chapters || 0,
      sections: meta.sections || meta.chapters || 0,
      createdAt: info.mtimeMs,
    });
  }
  books.sort((a, b) => b.createdAt - a.createdAt || a.file.localeCompare(b.file));
  await writeFile(EPUB_OUT, JSON.stringify({ generatedAt: Date.now(), books }, null, 2) + '\n', 'utf8');
  console.log(`[build-manifest] wrote ${books.length} book(s) → public/epubs/manifest.json`);
}

async function writeSitemap() {
  const lastmod = new Date().toISOString().slice(0, 10); // YYYY-MM-DD
  const xml = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    '  <url>',
    `    <loc>${SITE_URL}</loc>`,
    `    <lastmod>${lastmod}</lastmod>`,
    '    <changefreq>weekly</changefreq>',
    '    <priority>1.0</priority>',
    '  </url>',
    '</urlset>',
    '',
  ].join('\n');
  await writeFile(SITEMAP_OUT, xml, 'utf8');
  console.log('[build-manifest] wrote sitemap.xml');
}

async function main() {
  let files = [];
  try {
    files = await readdir(BLOGS_DIR);
  } catch (e) {
    console.error(`[build-manifest] cannot read ${BLOGS_DIR}:`, e.message);
    process.exit(1);
  }
  const mdFiles = files.filter((f) => MD_EXT.has(extname(f).toLowerCase())).sort();

  const posts = [];
  for (const file of mdFiles) {
    const full = join(BLOGS_DIR, file);
    const [raw, info] = await Promise.all([readFile(full, 'utf8'), stat(full)]);
    const { meta, body } = splitFrontmatter(raw);
    const title = meta.title || firstHeading(body) || firstLineTitle(body) || humanize(file);
    const words = wordCount(body);
    const dated = meta.date ? Date.parse(meta.date) : NaN;
    posts.push({
      id: 'blog:' + slug(file),
      file,
      title,
      excerpt: meta.excerpt || excerpt(body),
      words,
      readTime: Math.max(1, Math.round(words / 220)),
      createdAt: Number.isNaN(dated) ? info.mtimeMs : dated,
      ...(meta.collection ? { collection: meta.collection } : {}),
    });
  }
  posts.sort((a, b) => b.createdAt - a.createdAt || a.file.localeCompare(b.file));

  await writeFile(OUT, JSON.stringify({ generatedAt: Date.now(), posts }, null, 2) + '\n', 'utf8');
  console.log(`[build-manifest] wrote ${posts.length} post(s) → public/blogs/manifest.json`);

  await buildEpubManifest();
  await writeSitemap();
}

main().catch((e) => { console.error('[build-manifest] failed:', e); process.exit(1); });
