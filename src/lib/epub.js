// EPUB reader with lazy, per-chapter decompression. `openEpub` inflates only
// the tiny structure files (container + package + nav) and keeps the compressed
// bytes; `loadChapter` inflates just one chapter (and its images) on demand.
// So opening a 5 MB book only decompresses a few KB, and reading a chapter only
// touches that chapter — memory and work stay bounded no matter the book size.
// Chapters render in reader mode: the book's own CSS/scripts are dropped.

import { unzipSync, strFromU8 } from 'fflate';

const IMG_MIME = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', gif: 'image/gif', svg: 'image/svg+xml', webp: 'image/webp', bmp: 'image/bmp' };
const SKIP_RE = /\.(ttf|otf|woff2?|eot|css|mp3|mp4|m4a|aac|ogg|oga|wav|webm|mov)$/i;

// Inflate only the entries matching `pred` (by name). fflate reads the zip's
// central directory but decompresses nothing else.
function inflate(u8, pred) {
  return unzipSync(u8, { filter: (f) => !SKIP_RE.test(f.name) && pred(f.name) });
}

function parseXml(str, type = 'application/xml') {
  return new DOMParser().parseFromString(str, type);
}

// XHTML lets RCDATA/RAWTEXT elements self-close (`<title/>`, `<style/>`), but the
// HTML parser ignores the `/` and keeps the element open — so a self-closed
// `<title/>` in the head swallows the rest of the document (link, </head>, <body>,
// the whole chapter) as its text, leaving <body> empty and the page blank. EPUB
// content is XHTML, so normalize these to explicit open/close before HTML-parsing.
const RCDATA_SELF_CLOSE = /<(title|textarea|style|script|xmp|iframe|noembed|noframes|noscript)((?:\s[^>]*?)?)\s*\/>/gi;
function parseHtml(str) {
  return new DOMParser().parseFromString(str.replace(RCDATA_SELF_CLOSE, '<$1$2></$1>'), 'text/html');
}

function resolvePath(fromFile, rel) {
  const dir = fromFile.includes('/') ? fromFile.slice(0, fromFile.lastIndexOf('/')) : '';
  const stack = dir ? dir.split('/') : [];
  for (const part of rel.replace(/^\.\//, '').split('/')) {
    if (part === '..') stack.pop();
    else if (part && part !== '.') stack.push(part);
  }
  return stack.join('/');
}

// Resolve an in-book link clicked in a rendered chapter (e.g. the book's own
// table of contents) to a spine target. `fromPath` is the current chapter's zip
// path; `href` is the anchor's raw href. Returns { index, fragment } — index is
// the spine index of the target chapter (or -1 for a link within the current
// chapter), fragment is the trailing #id (or ''). Returns null for external
// links (http, mailto, …) or targets not in the spine, which the caller lets be.
export function resolveTocLink(spine, fromPath, href) {
  if (!href || /^(https?:|mailto:|tel:|data:|dict:|blob:|javascript:)/i.test(href)) return null;
  const [rel, fragment = ''] = href.split('#');
  if (!rel) return { index: -1, fragment }; // pure "#id" → within current chapter
  const target = resolvePath(fromPath, rel);
  const index = spine.findIndex((s) => s.path === target);
  return index >= 0 ? { index, fragment } : null;
}

// A spine document's TOC label is front/back matter (not a real chapter) when it
// starts with one of these — matched at the start so a real chapter like
// "The Copyright Wars" isn't caught. Numbering/punctuation is stripped first.
const MATTER_RE = [
  /^cover/, /^(half[-\s]?title|title\s*page|title$)/, /^front\s*matter/, /^frontispiece/,
  /^copyright/, /^imprint/, /^colophon/, /^publisher/, /^permissions?/, /^credits?/,
  /^dedication/, /^epigraph/, /^(table\s*of\s*)?contents$/, /^contents/,
  /^acknowledge?ments?/, /^acknowledgment/, /^about\s+(the\s+)?(author|publisher|book)/,
  /^(also|other)\s+(books?|works?|titles?)\s+by/, /^by\s+the\s+same\s+author/,
  /^(advance\s+)?praise\s+for/, /^reviews?$/,
  /^index$/, /^index\s+of/, /^bibliography/, /^references?$/, /^further\s+reading/, /^sources?$/,
  /^(end|foot)?notes?$/, /^glossary/, /^errata/, /^list\s+of\s+(illustrations|figures|tables|plates|maps)/,
  /^appendix\s*$/, /^appendices/,
];
export function isFrontBackMatter(label) {
  const s = (label || '').toLowerCase().replace(/^[^a-z]+/, '').trim();
  return !!s && MATTER_RE.some((re) => re.test(s));
}
// Real chapter count. Prefer the book's own TOC entries (deduped, front/back
// matter removed) — that's what a reader means by "chapters". Fall back to the
// spine when there's no usable TOC (unlabelled spine docs then count as one each).
export function countChapters(spine, labels) {
  const vals = labels ? Object.values(labels) : [];
  if (vals.length) {
    const seen = new Set();
    let c = 0;
    for (const l of vals) {
      const k = (l || '').toLowerCase().trim();
      if (!k || seen.has(k)) continue;
      seen.add(k);
      if (!isFrontBackMatter(l)) c++;
    }
    if (c > 0) return c;
  }
  const n = spine.filter((s) => !isFrontBackMatter(s.label)).length;
  return n > 0 ? n : spine.length;
}

function dcText(metaEl, name) {
  if (!metaEl) return '';
  for (const el of metaEl.getElementsByTagName('*')) {
    if (el.localName === name) return (el.textContent || '').trim();
  }
  return '';
}

function readToc(files, navPath, ncxPath) {
  const map = {};
  try {
    if (navPath && files[navPath]) {
      const doc = parseHtml(strFromU8(files[navPath]));
      const navs = [...doc.querySelectorAll('nav')];
      const nav = navs.find((n) => (n.getAttribute('epub:type') || n.getAttribute('type')) === 'toc') || navs[0];
      if (nav) nav.querySelectorAll('a[href]').forEach((a) => {
        const p = resolvePath(navPath, a.getAttribute('href').split('#')[0]);
        if (!(p in map)) map[p] = (a.textContent || '').replace(/\s+/g, ' ').trim();
      });
    } else if (ncxPath && files[ncxPath]) {
      const doc = parseXml(strFromU8(files[ncxPath]));
      doc.querySelectorAll('navPoint').forEach((np) => {
        const label = (np.querySelector('navLabel > text') || {}).textContent || '';
        const content = np.querySelector('content');
        const src = content && content.getAttribute('src');
        if (src) { const p = resolvePath(ncxPath, src.split('#')[0]); if (!(p in map)) map[p] = label.replace(/\s+/g, ' ').trim(); }
      });
    }
  } catch { /* labels are best-effort */ }
  return map;
}

// Open a book: inflate just the structure. Returns metadata + spine; the caller
// keeps the compressed `u8` and passes it back to loadChapter/chapterText.
export function openEpub(u8) {
  const p1 = inflate(u8, (n) => n === 'META-INF/container.xml' || /\.opf$/i.test(n));
  const container = p1['META-INF/container.xml'];
  if (!container) throw new Error('not an EPUB (no container.xml)');
  const rootfile = parseXml(strFromU8(container)).querySelector('rootfile');
  const opfPath = rootfile && rootfile.getAttribute('full-path');
  if (!opfPath || !p1[opfPath]) throw new Error('EPUB package file missing');
  const opf = parseXml(strFromU8(p1[opfPath]));

  const manifest = {};
  let navHref = null;
  opf.querySelectorAll('manifest > item').forEach((it) => {
    const id = it.getAttribute('id');
    manifest[id] = { href: it.getAttribute('href'), type: it.getAttribute('media-type') || '' };
    if (/\bnav\b/.test(it.getAttribute('properties') || '')) navHref = it.getAttribute('href');
  });
  const spineEl = opf.querySelector('spine');
  const ncxId = spineEl && spineEl.getAttribute('toc');
  const ncxHref = ncxId && manifest[ncxId] ? manifest[ncxId].href : null;
  const navPath = navHref ? resolvePath(opfPath, navHref) : null;
  const ncxPath = ncxHref ? resolvePath(opfPath, ncxHref) : null;

  const needToc = [navPath, ncxPath].filter(Boolean);
  const p2 = needToc.length ? inflate(u8, (n) => needToc.includes(n)) : {};
  const labels = readToc({ ...p1, ...p2 }, navPath, ncxPath);

  const spinePaths = [...opf.querySelectorAll('spine > itemref')]
    .map((ir) => manifest[ir.getAttribute('idref')])
    .filter((x) => x && /html|xml/.test(x.type))
    .map((x) => resolvePath(opfPath, x.href.split('#')[0]));

  // Cover image: EPUB2 puts <meta name="cover" content="item-id"> in metadata;
  // EPUB3 flags a manifest item with properties="cover-image". Fall back to the
  // first image whose id/href hints "cover". Path is resolved but not inflated —
  // loadCover() decompresses it on demand.
  let coverPath = null;
  try {
    let href = null;
    const metaCover = opf.querySelector('metadata > meta[name="cover"]');
    if (metaCover && manifest[metaCover.getAttribute('content')]) href = manifest[metaCover.getAttribute('content')].href;
    if (!href) {
      for (const it of opf.querySelectorAll('manifest > item')) {
        if (/\bcover-image\b/.test(it.getAttribute('properties') || '')) { href = it.getAttribute('href'); break; }
      }
    }
    if (!href) {
      for (const id in manifest) {
        const m = manifest[id];
        if (/^image\//.test(m.type) && /cover/i.test(id + ' ' + (m.href || ''))) { href = m.href; break; }
      }
    }
    if (href) coverPath = resolvePath(opfPath, href.split('#')[0]);
  } catch { /* cover is best-effort */ }

  const meta = opf.querySelector('metadata');
  const spine = spinePaths.map((path, i) => ({ path, label: labels[path] || 'Section ' + (i + 1) }));
  return {
    title: dcText(meta, 'title'),
    author: dcText(meta, 'creator'),
    coverPath,
    spine,
    chapters: countChapters(spine, labels), // real chapters (front/back matter excluded)
  };
}

// Fast book-length proxy: sum the *uncompressed* sizes of the content documents
// straight from the zip's central directory — no inflation, so it's near-instant
// regardless of book size. Returns total XHTML/HTML bytes (0 if unreadable).
export function estimateTextBytes(u8) {
  try {
    const n = u8.length;
    if (n < 22) return 0;
    const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
    // The End-Of-Central-Directory record sits at the tail, after an optional
    // comment (≤ 65535 bytes) — scan back for its signature.
    let eocd = -1;
    const stop = Math.max(0, n - 22 - 65535);
    for (let i = n - 22; i >= stop; i--) {
      if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
    }
    if (eocd < 0) return 0;
    const count = dv.getUint16(eocd + 10, true);
    let off = dv.getUint32(eocd + 16, true);
    if (count === 0xffff || off === 0xffffffff) return 0; // zip64 — bail (EPUBs don't need it)
    let total = 0;
    for (let i = 0; i < count && off + 46 <= n; i++) {
      if (dv.getUint32(off, true) !== 0x02014b50) break; // central-file-header signature
      const usize = dv.getUint32(off + 24, true);
      const fnLen = dv.getUint16(off + 28, true);
      const exLen = dv.getUint16(off + 30, true);
      const cmLen = dv.getUint16(off + 32, true);
      let name = '';
      for (let j = 0; j < fnLen; j++) name += String.fromCharCode(u8[off + 46 + j]);
      if (/\.(x?html?|htm)$/i.test(name)) total += usize;
      off += 46 + fnLen + exLen + cmLen;
    }
    return total;
  } catch { return 0; }
}

// Decompress just the cover image and return an object-URL for it (or null).
// Caller revokes the URL when done.
export function loadCover(u8, path) {
  if (!path) return null;
  const files = inflate(u8, (n) => n === path);
  const bytes = files[path];
  if (!bytes) return null;
  const ext = (path.split('.').pop() || '').toLowerCase();
  return URL.createObjectURL(new Blob([bytes], { type: IMG_MIME[ext] || 'application/octet-stream' }));
}

// Plain text of one chapter (excerpt/word-count). Inflates only that chapter.
export function chapterText(u8, path) {
  const files = inflate(u8, (n) => n === path);
  const body = files[path] ? parseHtml(strFromU8(files[path])).body : null;
  return body ? (body.textContent || '') : '';
}

// Render one chapter → { html, imageUrls }. Inflates the chapter, then only the
// images it references. Caller revokes imageUrls when leaving the book.
export function loadChapter(u8, path) {
  const imageUrls = [];
  const files = inflate(u8, (n) => n === path);
  const raw = files[path];
  if (!raw) return { html: '', imageUrls };
  const body = parseHtml(strFromU8(raw)).body;
  if (!body) return { html: '', imageUrls };
  body.querySelectorAll('script, style, link, meta, title').forEach((n) => n.remove());
  body.querySelectorAll('[style]').forEach((n) => n.removeAttribute('style'));

  const imgEls = [...body.querySelectorAll('img, image')];
  const wanted = new Map(); // resolved path -> element
  for (const img of imgEls) {
    const s = img.getAttribute('src') || img.getAttribute('xlink:href') || img.getAttribute('href');
    if (s && !/^(https?:|data:)/.test(s)) wanted.set(resolvePath(path, s.split('#')[0]), img);
  }
  if (wanted.size) {
    const imgFiles = inflate(u8, (n) => wanted.has(n));
    for (const [p, img] of wanted) {
      const bytes = imgFiles[p];
      if (!bytes) continue;
      const ext = (p.split('.').pop() || '').toLowerCase();
      const url = URL.createObjectURL(new Blob([bytes], { type: IMG_MIME[ext] || 'application/octet-stream' }));
      imageUrls.push(url);
      img.setAttribute('src', url);
      img.removeAttribute('xlink:href'); img.removeAttribute('href');
    }
  }
  return { html: body.innerHTML, imageUrls };
}
