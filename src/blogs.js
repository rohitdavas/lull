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
