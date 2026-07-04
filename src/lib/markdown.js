import { marked } from 'marked';

marked.setOptions({ gfm: true, breaks: true });

export function renderMarkdown(md) {
  try {
    return marked.parse(md);
  } catch {
    return '<pre>' + escapeHtml(md) + '</pre>';
  }
}

function escapeHtml(s) {
  return s.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
}

// Strip a leading YAML frontmatter block; return { meta, body }.
export function splitFrontmatter(md) {
  const m = md.match(/^﻿?---\r?\n([\s\S]*?)\r?\n---\r?\n?/);
  if (!m) return { meta: {}, body: md };
  const meta = {};
  for (const line of m[1].split(/\r?\n/)) {
    const kv = line.match(/^([A-Za-z0-9_-]+):\s*(.*)$/);
    if (kv) meta[kv[1].toLowerCase()] = kv[2].replace(/^["']|["']$/g, '').trim();
  }
  return { meta, body: md.slice(m[0].length) };
}

export function stripMd(md) {
  return md
    .replace(/^---[\s\S]*?---/, '')
    .replace(/```[\s\S]*?```/g, '')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/[#>*_`~-]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function titleFromHeading(md) {
  const m = md.match(/^#\s+(.+)$/m);
  return m ? m[1].trim() : '';
}

// For plain-text files with no heading: first short-ish non-empty line.
export function firstLineTitle(md) {
  for (const raw of md.split(/\r?\n/)) {
    const line = stripMd(raw).trim();
    if (line && line.length <= 100) return line;
    if (line) return line.slice(0, 90).trim() + '…';
  }
  return '';
}

export function humanizeFilename(name) {
  return name
    .replace(/\.[^.]+$/, '')
    .replace(/[-_]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

export function readTime(md) {
  const w = stripMd(md).split(/\s+/).filter(Boolean).length;
  return Math.max(1, Math.round(w / 220));
}

export function excerpt(md) {
  const t = stripMd(md.replace(/^#\s+.+$/m, ''));
  return t.slice(0, 180);
}

export function slug(s) {
  return (
    (s || 'post')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 80) || 'post'
  );
}
