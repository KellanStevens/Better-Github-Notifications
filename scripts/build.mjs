import { build, context } from 'esbuild';

const options = {
  entryPoints: ['src/content.ts'],
  bundle: true,
  target: 'es2022',
  loader: { '.css': 'text', '.html': 'text' },
  outfile: 'extension/content.js',
  logLevel: 'info',
};

const preview = process.argv.includes('--preview');
if (preview || process.argv.includes('--watch')) {
  if (preview) {
    const { startPreview } = await import('./preview.mjs');
    const page = await startPreview();
    options.plugins = [
      {
        name: 'preview',
        setup(builder) {
          builder.onEnd(async ({ errors }) => {
            if (!errors.length) await page.goto('https://github.com/demo/project');
          });
        },
      },
    ];
    page.on('close', () => process.exit(0));
  }
  const watcher = await context(options);
  await watcher.watch();
} else {
  await build(options);
}
