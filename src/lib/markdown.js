import { marked } from 'marked';
import markedFootnote from 'marked-footnote';

// Obsidian / GitHub callouts:  > [!note] Optional title  (+ body lines)
const CALLOUT_ICONS = {
  note: 'ℹ', info: 'ℹ', tip: '✦', hint: '✦', important: '❖', success: '✓', check: '✓',
  done: '✓', question: '?', help: '?', faq: '?', warning: '△', caution: '△', attention: '△',
  danger: '⚠', error: '⚠', bug: '✱', example: '❯', quote: '❝', abstract: '❡', summary: '❡',
};
const calloutExt = {
  name: 'callout',
  level: 'block',
  start(src) { const m = src.match(/^ {0,3}> *\[!/m); return m ? m.index : undefined; },
  tokenizer(src) {
    const m = /^(?: {0,3}>.*(?:\r?\n|$))+/.exec(src);
    if (!m) return;
    const raw = m[0];
    const inner = raw.replace(/^ {0,3}> ?/gm, '');
    const fm = /^\[!([\w-]+)\]([+-]?)[ \t]*(.*)(?:\r?\n|$)([\s\S]*)$/.exec(inner);
    if (!fm) return; // ordinary blockquote — let marked handle it
    const type = fm[1].toLowerCase();
    const title = (fm[3] || '').trim() || (type.charAt(0).toUpperCase() + type.slice(1));
    return {
      type: 'callout',
      raw,
      calloutType: type,
      icon: CALLOUT_ICONS[type] || 'ℹ',
      titleTokens: this.lexer.inlineTokens(title),
      tokens: this.lexer.blockTokens(fm[4] || ''),
    };
  },
  renderer(t) {
    return `<div class="markdown-alert markdown-alert-${t.calloutType}">`
      + `<div class="markdown-alert-title"><span class="markdown-alert-icon">${t.icon}</span>${this.parser.parseInline(t.titleTokens)}</div>`
      + this.parser.parse(t.tokens)
      + '</div>';
  },
};

// ==highlight== (Obsidian / extended markdown)
const highlightExt = {
  name: 'eqhighlight',
  level: 'inline',
  start(src) { return src.indexOf('=='); },
  tokenizer(src) {
    const m = /^==(?=\S)([\s\S]*?\S)==/.exec(src);
    if (m) return { type: 'eqhighlight', raw: m[0], text: m[1], tokens: this.lexer.inlineTokens(m[1]) };
  },
  renderer(t) { return `<mark>${this.parser.parseInline(t.tokens)}</mark>`; },
};

// [[wikilinks]] and [[target|alias]] — clicking opens a library item with a
// matching title (handled in the reader); otherwise it's inert, never broken.
const wikilinkExt = {
  name: 'wikilink',
  level: 'inline',
  start(src) { return src.indexOf('[['); },
  tokenizer(src) {
    const m = /^\[\[([^\]|\n]+?)(?:\|([^\]\n]+?))?\]\]/.exec(src);
    if (m) return { type: 'wikilink', raw: m[0], target: m[1].trim(), alias: (m[2] || m[1]).trim() };
  },
  renderer(t) {
    const tgt = t.target.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
    const alias = t.alias.replace(/&/g, '&amp;').replace(/</g, '&lt;');
    return `<a class="wikilink" data-wikilink="${tgt}" href="#">${alias}</a>`;
  },
};

// Footnotes ([^1]) plus our callout + inline extensions. gfm gives us tables,
// task lists and strikethrough.
marked.use(markedFootnote());
marked.use({ extensions: [calloutExt, highlightExt, wikilinkExt] });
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
    .replace(/\[![\w-]+\][+-]?/g, '')                             // callout markers
    .replace(/\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g, (m, a, b) => b || a) // wikilinks
    .replace(/==/g, '')                                           // highlight marks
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

const scheduleIdle =
  typeof requestIdleCallback === 'function'
    ? (fn) => requestIdleCallback(fn, { timeout: 250 })
    : (fn) => setTimeout(fn, 0);

// Render markdown into `el` progressively. The whole document is parsed once
// (so cross-block features like footnotes and callouts resolve correctly), then
// the resulting DOM nodes are inserted in batches: the first screenful appears
// immediately so reading can begin, and the rest streams in during idle time.
// `onBatch({ done })` fires after each insert; abort via `signal` (AbortSignal).
export function progressiveRender(el, source, { html = false, firstBatchChars = 1600, batchSize = 8, onBatch, signal } = {}) {
  el.innerHTML = '';
  const staging = document.createElement('div');
  staging.innerHTML = html ? source : renderMarkdown(source); // full parse — features resolve here
  const nodes = Array.from(staging.childNodes);
  let i = 0;

  const insertBatch = (limitByChars) => {
    const frag = document.createDocumentFragment();
    let chars = 0;
    while (i < nodes.length) {
      const n = nodes[i];
      frag.appendChild(n); // appendChild moves the node out of staging
      i++;
      chars += (n.textContent || '').length;
      if (limitByChars ? (chars >= firstBatchChars && frag.childNodes.length >= 2) : frag.childNodes.length >= batchSize) break;
    }
    el.appendChild(frag);
  };

  // First batch: enough to fill the viewport, inserted right away.
  insertBatch(true);
  onBatch && onBatch({ done: i >= nodes.length });

  return new Promise((resolve) => {
    if (i >= nodes.length) return resolve({ aborted: false });
    const step = () => {
      if (signal && signal.aborted) return resolve({ aborted: true });
      insertBatch(false);
      const done = i >= nodes.length;
      onBatch && onBatch({ done });
      if (done) resolve({ aborted: false });
      else scheduleIdle(step);
    };
    scheduleIdle(step);
  });
}
