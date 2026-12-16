import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { zipSync } from 'fflate';

const manifest = JSON.parse(await readFile('extension/manifest.json', 'utf8'));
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
