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
    .replace(/<[^>]+>/g, ' ')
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

export function firstLineTitle(md) {
  for (const raw of md.split(/\r?\n/)) {
    const line = stripMd(raw).trim();
    if (line && line.length <= 100) return line;
    if (line) return line.slice(0, 90).trim() + '…';
  }
  return '';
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

// ---------------------------------------------------------------------------
// Progressive (lazy) rendering
// ---------------------------------------------------------------------------

// Split markdown into top-level blocks on blank lines, keeping fenced code
// blocks intact. Good enough for streaming prose in reading order; a loose list
// separated by blank lines renders as adjacent lists, which is visually fine.
export function splitBlocks(md) {
  const lines = md.split(/\r?\n/);
  const blocks = [];
  let buf = [];
  let inFence = false;
  let fence = '';
  const flush = () => {
    const b = buf.join('\n').trim();
    if (b) blocks.push(b);
    buf = [];
  };
  for (const line of lines) {
    const m = line.match(/^\s*(`{3,}|~{3,})/);
    if (inFence) {
      buf.push(line);
      if (m && line.trim().startsWith(fence)) { inFence = false; flush(); }
      continue;
    }
    if (m) {
      flush();
      inFence = true;
      fence = m[1][0].repeat(3);
      buf.push(line);
      continue;
    }
    if (line.trim() === '') flush();
    else buf.push(line);
  }
  flush();
  return blocks;
}

const scheduleIdle =
  typeof requestIdleCallback === 'function'
    ? (fn) => requestIdleCallback(fn, { timeout: 250 })
    : (fn) => setTimeout(fn, 0);

// Render markdown into `el` progressively: the first screenful is painted
// synchronously so reading can begin immediately, then remaining blocks stream
// in during idle time. `onBatch({ done })` fires after each append; abort via
// `signal` (AbortSignal) when the user navigates away.
export function progressiveRender(el, md, { firstBatchChars = 1600, batchSize = 6, onBatch, signal } = {}) {
  const blocks = splitBlocks(md);
  el.innerHTML = '';
  let i = 0;

  // First batch: enough to fill the viewport, rendered right away.
  let chars = 0;
  const first = [];
  while (i < blocks.length && (chars < firstBatchChars || first.length < 2)) {
    first.push(renderMarkdown(blocks[i]));
    chars += blocks[i].length;
    i++;
  }
  el.insertAdjacentHTML('beforeend', first.join(''));
  onBatch && onBatch({ done: i >= blocks.length });

  return new Promise((resolve) => {
    if (i >= blocks.length) return resolve({ aborted: false });
    const step = () => {
      if (signal && signal.aborted) return resolve({ aborted: true });
      const html = [];
      for (let n = 0; n < batchSize && i < blocks.length; n++, i++) html.push(renderMarkdown(blocks[i]));
      el.insertAdjacentHTML('beforeend', html.join(''));
      const done = i >= blocks.length;
      onBatch && onBatch({ done });
      if (done) resolve({ aborted: false });
      else scheduleIdle(step);
    };
    scheduleIdle(step);
  });
}
