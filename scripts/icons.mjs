import { Resvg } from '@resvg/resvg-js';
import { mkdir, readFile, writeFile } from 'node:fs/promises';

const source = await readFile('src/icon.svg');
const manifest = JSON.parse(await readFile('extension/manifest.json', 'utf8'));
await mkdir('extension/icons', { recursive: true });
for (const [size, file] of Object.entries(manifest.icons)) {
  const icon = new Resvg(source, { fitTo: { mode: 'width', value: Number(size) } }).render();
  await writeFile('extension/' + file, icon.asPng());
}
