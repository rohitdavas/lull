// Runtime blog loading: the app fetches an index (manifest.json) on startup,
// then fetches each post's markdown on demand when it's opened. Nothing is
// bundled — blogs are plain static files under /blogs, so content can be
// updated on the server without rebuilding the app.

const BASE = import.meta.env.BASE_URL || '/';
export const blogsBase = BASE + 'blogs/';

// Fetch the index of available posts. Returns lightweight post objects
// (metadata only); `content` is filled lazily by fetchBlogContent.
export async function loadBlogIndex() {
  const res = await fetch(blogsBase + 'manifest.json', { cache: 'no-cache' });
  if (!res.ok) throw new Error('manifest ' + res.status);
  const data = await res.json();
  return (data.posts || []).map((m) => ({
    id: m.id,
    title: m.title,
    source: 'blog',
    url: blogsBase + m.file,
    excerpt: m.excerpt || '',
    readTimeMin: m.readTime || 0,
    createdAt: m.createdAt || 0,
    collection: m.collection || null,
    content: null,
  }));
}

export async function fetchBlogContent(url, signal) {
  const res = await fetch(url, { signal });
  if (!res.ok) throw new Error('blog ' + res.status);
  return res.text();
}

// Built-in sample books. Same idea as blogs: the .epub files are plain static
// assets under /epubs, indexed by a manifest and fetched on demand when opened
// (never bundled, never copied into the user's IndexedDB).
export const epubsBase = BASE + 'epubs/';

export async function loadEpubIndex() {
  let res;
  try { res = await fetch(epubsBase + 'manifest.json', { cache: 'no-cache' }); }
  catch { return []; }
  if (!res.ok) return []; // no sample books shipped — fine
  const data = await res.json();
  return (data.books || []).map((m) => ({
    id: m.id,
    title: m.title,
    author: m.author || '',
    source: 'blog',          // built-in / first-party, not a user file
    format: 'epub',
    url: epubsBase + m.file,  // fetched on open instead of read from IndexedDB
    excerpt: m.author ? 'by ' + m.author : '',
    readTimeMin: 0,
    chapters: m.chapters || 0,
    sections: m.sections || m.chapters || 0,
    createdAt: m.createdAt || 0,
    collection: null,
    content: null,
  }));
}
