import { chromium } from 'playwright';

const shell = `<!doctype html>
<meta charset="utf-8">
<title>Inbox playground</title>
<link rel="stylesheet" href="/tooltip.css">
<style>
  body { margin: 0; font: 15px system-ui; color: #1f2328; }
  header { display:flex; align-items:center; justify-content:space-between; padding:16px 32px; background:#f6f8fa; border-bottom:1px solid #d1d9e0; }
  a { color:inherit; padding:6px 12px; border:1px solid #d1d9e0; border-radius:6px; text-decoration:none; }
  main { margin: 48px auto; max-width: 640px; padding: 24px; }
</style>
<header><strong>demo / project</strong><a id="notification-indicator" href="/notifications">Inbox</a></header>
<main><h1>Inbox playground</h1><p>Hover over Inbox or focus it and press ↓. All notifications are simulated.</p>
<p>Save a change in <code>src/</code> to reload this page.</p></main>
<script src="/content.js"></script>`;

export async function startPreview({ headless = false } = {}) {
  const browser = await chromium.launch({
    channel: 'chromium',
    headless,
    executablePath: process.env.CHROMIUM,
  });
  const page = await browser.newPage({ viewport: null, serviceWorkers: 'block' });
  page.on('close', () => void browser.close());
  // Serve the current bundle as a page script so reloads always pick up the latest build.
  await page.context().route('**/*', async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.origin !== 'https://github.com') return route.abort();
    if (request.isNavigationRequest())
      return route.fulfill({ contentType: 'text/html', body: shell });
    if (url.pathname === '/content.js' || url.pathname === '/tooltip.css') {
      return route.fulfill({ path: 'extension' + url.pathname });
    }
    if (url.pathname !== '/notifications') return route.abort();
    const titles = [
      'Fix keyboard focus in the inbox',
      'Update the installation guide',
      'Improve notification loading',
    ];
    const body = titles
      .map(
        (
          title,
          i,
        ) => `<li data-notification-id="${i + 1}" class="${i < 2 ? 'notification-unread' : 'notification-read'}">
      <a href="/demo/project/issues/${i + 1}">${title}</a>
      <relative-time datetime="${new Date(Date.now() - (i + 1) * 3600000).toISOString()}"></relative-time>
    </li>`,
      )
      .join('');
    return route.fulfill({ contentType: 'text/html', body });
  });
  return page;
}
