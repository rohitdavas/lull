// Writes dist/sw.js after a build: scripts/sw-template.js plus the list of files
// to precache and a version hashed from their contents, so any change to the
// site (or to the worker itself) installs a fresh cache.

import { createHash } from 'node:crypto';
import { readdir, readFile, writeFile } from 'node:fs/promises';
import { join, relative, resolve, sep } from 'node:path';

// Published, but never needed to use the app offline.
const SKIP = new Set(['sw.js', 'og-image.png', 'robots.txt', 'sitemap.xml']);
const TEMPLATE = new URL('./sw-template.js', import.meta.url);

export default function serviceWorker() {
  let outDir;
  return {
    name: 'lull-service-worker',
    apply: 'build',
    configResolved(config) { outDir = resolve(config.root, config.build.outDir); },
    async closeBundle() {
      const entries = await readdir(outDir, { recursive: true, withFileTypes: true });
      const files = entries
        .filter((d) => d.isFile() && !d.name.startsWith('.'))
        .map((d) => relative(outDir, join(d.parentPath || d.path, d.name)).split(sep).join('/'))
        .filter((f) => !SKIP.has(f))
        .sort();
      const template = await readFile(TEMPLATE, 'utf8');
      const hash = createHash('sha256').update(template);
      for (const f of files) hash.update(f).update(await readFile(join(outDir, f)));
      const urls = files.map((f) => f.split('/').map(encodeURIComponent).join('/'));
      const sw = template
        .replace("'__VERSION__'", JSON.stringify(hash.digest('hex').slice(0, 12)))
        .replace('__FILES__', () => JSON.stringify(urls, null, 2));
      await writeFile(join(outDir, 'sw.js'), sw, 'utf8');
    },
  };
}
