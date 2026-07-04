// Minimal EPUB reader. Unzips the book off the main thread, reads the OPF
// package for metadata and the spine (reading order), then concatenates each
// chapter's body into one HTML string for the reader — stripping the book's own
// CSS/scripts so it takes on Lull's reader typography. Images become blob URLs.

import { unzip, strFromU8 } from 'fflate';

const IMG_MIME = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', gif: 'image/gif', svg: 'image/svg+xml', webp: 'image/webp', bmp: 'image/bmp' };
// We render in reader mode, so fonts/CSS/media are dead weight — don't spend
// time (or memory) decompressing them. Big books often ship multi-MB fonts.
const SKIP_RE = /\.(ttf|otf|woff2?|eot|css|mp3|mp4|m4a|aac|ogg|oga|wav|webm|mov)$/i;

// Async unzip: fflate decompresses entries in a worker, keeping large books
// from blocking the UI. The filter skips files we never use.
function unzipAsync(u8) {
  return new Promise((resolve, reject) => {
    unzip(u8, { filter: (f) => !SKIP_RE.test(f.name) }, (err, files) => (err ? reject(err) : resolve(files)));
  });
}

function parseXml(str, type = 'application/xml') {
  return new DOMParser().parseFromString(str, type);
}

// Resolve a relative href against the directory of the referring file.
function resolvePath(fromFile, rel) {
  const dir = fromFile.includes('/') ? fromFile.slice(0, fromFile.lastIndexOf('/')) : '';
  const stack = dir ? dir.split('/') : [];
  for (const part of rel.replace(/^\.\//, '').split('/')) {
    if (part === '..') stack.pop();
    else if (part && part !== '.') stack.push(part);
  }
  return stack.join('/');
}

// Text of the first Dublin Core element with the given local name (dc:title…).
function dcText(metaEl, name) {
  if (!metaEl) return '';
  for (const el of metaEl.getElementsByTagName('*')) {
    if (el.localName === name) return (el.textContent || '').trim();
  }
  return '';
}

function readOpf(files) {
  const container = files['META-INF/container.xml'];
  if (!container) throw new Error('not an EPUB (no container.xml)');
  const rootfile = parseXml(strFromU8(container)).querySelector('rootfile');
  const opfPath = rootfile && rootfile.getAttribute('full-path');
  if (!opfPath || !files[opfPath]) throw new Error('EPUB package file missing');
  const opf = parseXml(strFromU8(files[opfPath]));
  const manifest = {};
  opf.querySelectorAll('manifest > item').forEach((it) => {
    manifest[it.getAttribute('id')] = { href: it.getAttribute('href'), type: it.getAttribute('media-type') || '' };
  });
  const spine = [...opf.querySelectorAll('spine > itemref')]
    .map((ir) => manifest[ir.getAttribute('idref')])
    .filter((x) => x && /html|xml/.test(x.type));
  const meta = opf.querySelector('metadata');
  return { opfPath, spine, title: dcText(meta, 'title'), author: dcText(meta, 'creator') };
}

// Parse a whole book → { title, author, html, imageUrls, excerpt, readTime }.
// Caller must revoke imageUrls when done with the book.
export async function parseEpub(u8) {
  const files = await unzipAsync(u8);
  const { opfPath, spine, title, author } = readOpf(files);

  const imageUrls = [];
  const blobUrlFor = (path) => {
    const bytes = files[path];
    if (!bytes) return null;
    const ext = (path.split('.').pop() || '').toLowerCase();
    const url = URL.createObjectURL(new Blob([bytes], { type: IMG_MIME[ext] || 'application/octet-stream' }));
    imageUrls.push(url);
    return url;
  };

  const parts = [];
  let words = 0;
  let excerpt = '';
  for (const item of spine) {
    const path = resolvePath(opfPath, item.href.split('#')[0]);
    const raw = files[path];
    if (!raw) continue;
    const body = parseXml(strFromU8(raw), 'text/html').body;
    if (!body) continue;
    body.querySelectorAll('script, style, link, meta, title').forEach((n) => n.remove());
    body.querySelectorAll('[style]').forEach((n) => n.removeAttribute('style'));
    body.querySelectorAll('img, image').forEach((img) => {
      const s = img.getAttribute('src') || img.getAttribute('xlink:href') || img.getAttribute('href');
      if (s && !/^(https?:|data:)/.test(s)) {
        const url = blobUrlFor(resolvePath(path, s.split('#')[0]));
        if (url) { img.setAttribute('src', url); img.removeAttribute('xlink:href'); img.removeAttribute('href'); }
      }
    });
    const t = body.textContent || '';
    words += t.split(/\s+/).filter(Boolean).length; // whole-book word count
    if (excerpt.length < 220) excerpt += ' ' + t;   // light preview from the front
    parts.push('<section class="epub-ch">' + body.innerHTML + '</section>');
  }

  return {
    title, author, imageUrls,
    html: parts.join('\n'),
    excerpt: excerpt.replace(/\s+/g, ' ').trim().slice(0, 180),
    readTime: Math.max(1, Math.round(words / 220)),
  };
}
