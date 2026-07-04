import {
  splitFrontmatter,
  titleFromHeading,
  firstLineTitle,
  humanizeFilename,
  excerpt,
  readTime,
  slug,
} from './lib/markdown.js';

// Bundle every markdown file in /blogs directly into the app at build time.
// `eager: true` inlines the raw text — no runtime fetch, no manifest, no server.
// Adding a post is: drop a .md file in blogs/ and rebuild.
const modules = import.meta.glob('/blogs/*.{md,markdown,txt}', {
  query: '?raw',
  import: 'default',
  eager: true,
});

export const blogPosts = Object.entries(modules)
  .map(([path, raw]) => {
    const file = path.split('/').pop();
    const { meta, body } = splitFrontmatter(raw);
    const title =
      meta.title ||
      titleFromHeading(body) ||
      firstLineTitle(body) ||
      humanizeFilename(file);
    const created = meta.date ? Date.parse(meta.date) : NaN;
    return {
      // Stable id (survives rebuilds) so reading progress persists.
      id: 'blog:' + slug(file),
      title,
      source: 'blog',
      content: body,
      excerpt: meta.excerpt || excerpt(body),
      readTimeMin: readTime(body),
      createdAt: Number.isNaN(created) ? 0 : created,
      order: file.toLowerCase(),
    };
  })
  // Newest first when dated; otherwise stable by filename.
  .sort((a, b) => b.createdAt - a.createdAt || a.order.localeCompare(b.order));
