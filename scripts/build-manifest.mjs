#!/usr/bin/env node
// Scans public/blogs/ and writes public/blogs/manifest.json — the index the app
// fetches at runtime to populate the library. Static hosts can't list a
// directory, so this manifest is how the app discovers which posts exist.
//
// Runs automatically via the `predev` / `prebuild` npm hooks; run manually with
// `node scripts/build-manifest.mjs`.

import { readdir, readFile, writeFile, stat } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, join, extname } from 'node:path';

const __dirname = dirname(fileURLToPath(import.meta.url));
const BLOGS_DIR = join(__dirname, '..', 'public', 'blogs');
const OUT = join(BLOGS_DIR, 'manifest.json');
const MD_EXT = new Set(['.md', '.markdown', '.txt']);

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
}

main().catch((e) => { console.error('[build-manifest] failed:', e); process.exit(1); });
