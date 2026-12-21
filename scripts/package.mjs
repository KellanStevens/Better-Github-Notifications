import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { zipSync } from 'fflate';

const manifest = JSON.parse(await readFile('extension/manifest.json', 'utf8'));
const pkg = JSON.parse(await readFile('package.json', 'utf8'));
if (manifest.version !== pkg.version) {
  throw new Error('Versions in package.json and extension/manifest.json must match.');
}
const files = [
  'manifest.json',
  ...Object.values(manifest.icons),
  ...manifest.content_scripts.flatMap((script) => [...script.js, ...script.css]),
];
const entries = await Promise.all(
  files.map(async (file) => [file, await readFile('extension/' + file)]),
);
await mkdir('dist', { recursive: true });
await writeFile('dist/better-github-notifications.zip', zipSync(Object.fromEntries(entries)));

// Keep Firefox signing metadata out of the Chrome and Safari manifest.
const firefoxManifest = {
  ...manifest,
  browser_specific_settings: {
    gecko: {
      id: 'better-github-notifications@kellanstevens.github.io',
      data_collection_permissions: { required: ['none'] },
    },
  },
};
const firefox = Object.fromEntries(entries);
firefox['manifest.json'] = Buffer.from(JSON.stringify(firefoxManifest, null, 2));
await writeFile('dist/better-github-notifications-firefox.zip', zipSync(firefox));
