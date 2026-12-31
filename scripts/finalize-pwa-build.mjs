import { createHash } from 'node:crypto';
import { readFile, writeFile, readdir } from 'node:fs/promises';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../dist/', import.meta.url));
const packageJson = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'));
const manifest = JSON.parse(await readFile(join(root, '.vite/manifest.json'), 'utf8'));
const files = new Set(['/index.html', '/manifest.webmanifest', '/imperium-icon.svg', '/icons/imperium-180.png', '/icons/imperium-192.png', '/icons/imperium-512.png']);
for (const entry of Object.values(manifest)) {
  if (entry.file) files.add('/' + entry.file.replaceAll(sep, '/'));
  for (const css of entry.css || []) files.add('/' + css.replaceAll(sep, '/'));
  for (const asset of entry.assets || []) files.add('/' + asset.replaceAll(sep, '/'));
}
async function walk(directory) {
  for (const item of await readdir(directory, { withFileTypes: true })) {
    const full = join(directory, item.name);
    if (item.isDirectory()) await walk(full);
    else {
      const path = '/' + relative(root, full).replaceAll(sep, '/');
      if (/\.(?:svg|png|jpe?g|webp|avif|woff2?|ttf|otf|css|js)$/i.test(path) && !path.endsWith('/sw.js')) files.add(path);
    }
  }
}
await walk(root);
const assets = [...files].sort();
const version = createHash('sha256').update(`${packageJson.version}\n${assets.join('\n')}`).digest('hex').slice(0, 12);
const swTemplate = await readFile(new URL('../public/sw.js', import.meta.url), 'utf8');
const sw = swTemplate.replace('__IMPERIUM_CACHE_NAME__', `imperium-shell-${packageJson.version}-${version}`)
  .replace('__IMPERIUM_BUILD_VERSION__', `${packageJson.version}+${version}`)
  .replace('__IMPERIUM_APP_ASSETS__', JSON.stringify(assets));
await writeFile(join(root, 'sw.js'), sw);
console.log(`Prepared versioned IMPERIUM shell (${assets.length} public assets).`);
