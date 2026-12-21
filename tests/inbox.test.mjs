import test from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { mkdtemp, cp, readFile, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

async function previewPage(t) {
  // Expose the panel to Playwright locators only in the temporary test build.
  const dir = await mkdtemp(join(tmpdir(), 'inbox-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  await cp('extension', dir, { recursive: true });
  const file = join(dir, 'content.js');
  await writeFile(file, (await readFile(file, 'utf8')).replace(/mode: "closed"/g, 'mode: "open"'));
  const browser = await chromium.launchPersistentContext('', {
    channel: 'chromium',
    executablePath: process.env.CHROMIUM,
    args: ['--disable-extensions-except=' + dir, '--load-extension=' + dir],
  });
  t.after(() => browser.close());
  const page = await browser.newPage();
  page.setDefaultTimeout(4000);
  return page;
}

test('preview the inbox in Chromium', async (t) => {
  const page = await previewPage(t);
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  let calls = 0;
  let release;
  const delayed = new Promise((resolve) => {
    release = resolve;
  });
  let response = `<li class="notifications-list-item notification-unread" data-notification-id="1">
    <a class="notification-list-item-link" href="/org/repo/pull/7"><p class="f6">org/repo #7</p>
    <p class="markdown-title">Fix &lt;input&gt; spacing</p></a><relative-time datetime="2026-01-01"></relative-time></li>
    <a rel="next" href="/notifications?page=2">Next</a>`;
  await page.route('**/*', async (route) => {
    const url = new URL(route.request().url());
    let body = `<header style="text-align:right;padding:16px">
      <context-region-crumb style="float:left"><a href="/notifications" aria-current="page">Notifications</a></context-region-crumb>
      <a id="inbox" data-target="notification-indicator.link" href="/notifications" aria-labelledby="label" data-hotkey="g n"><span>Inbox</span></a>
      <tool-tip for="inbox" id="label">You have no unread notifications</tool-tip>
    </header><tool-tip for="another">Other shortcut</tool-tip>`;
    if (url.pathname === '/notifications') {
      if (url.searchParams.get('query') === 'is:unread') {
        return route.fulfill({ contentType: 'text/html', body: response });
      }
      calls++;
      if (calls === 2) await delayed;
      body = url.search
        ? '<li data-notification-id="2"><a href="/org/repo/issues/9">Second thread</a></li>'
        : response;
    }
    return route.fulfill({ contentType: 'text/html', body });
  });
  const prefetched = page.waitForResponse('https://github.com/notifications');
  await page.goto('https://github.com/org/repo');
  await (await prefetched).finished();
  assert.equal(calls, 1);
  const title = page.locator('context-region-crumb a');
  const button = page.locator('#inbox');
  await page.locator('#inbox[data-inbox-hover-count="1"]').waitFor();
  assert.equal(await title.getAttribute('data-inbox-hover-count'), null);
  await title.hover();
  await title.press('ArrowDown');
  await page.waitForTimeout(250);
  assert.equal(await page.locator('section').count(), 0);
  assert.equal(calls, 1);
  const panel = page.locator('section');
  await button.hover();
  const first = page.locator('.row.unread');
  await first.waitFor();
  const spinner = page.locator('#spinner');
  await spinner.waitFor();
  await first.evaluate((el) => (el.dataset.preserved = 'true'));
  release();
  await spinner.waitFor({ state: 'hidden' });
  assert.equal(await first.getAttribute('data-preserved'), 'true');
  assert.equal(await page.locator('#label').isVisible(), false);
  assert.equal(
    await page.getByRole('link', { name: 'You have no unread notifications' }).count(),
    1,
  );
  assert.equal(await button.getAttribute('data-hotkey'), 'g n');
  assert.equal(await page.getByText('Other shortcut').isVisible(), true);
  await button.evaluate((link) => {
    link.setAttribute('aria-describedby', 'late-tip');
    document.body.insertAdjacentHTML('beforeend', '<div id="late-tip" role="tooltip">G N</div>');
  });
  assert.equal(await page.locator('#late-tip').isVisible(), false);
  await first.hover();
  assert.match(await first.innerText(), /Fix <input> spacing/);
  assert.equal(await first.getAttribute('href'), 'https://github.com/org/repo/pull/7');
  await page.waitForTimeout(300);
  await page.getByText('Load more').click();
  await page.getByText('Second thread').waitFor();
  await page.mouse.move(5, 500);
  await panel.waitFor({ state: 'detached' });
  await button.press('ArrowDown');
  await first.waitFor();
  await spinner.waitFor({ state: 'hidden' });
  assert.equal(calls, 5);
  assert.equal(await first.getAttribute('data-preserved'), 'true');
  await page.getByText('Second thread').waitFor();
  assert.equal(await first.evaluate((el) => el.matches(':focus')), true);
  await button.focus();
  await panel.waitFor({ state: 'detached' });
  await button.press('ArrowDown');
  await first.waitFor();
  await spinner.waitFor({ state: 'hidden' });
  assert.equal(calls, 7);
  response = Array.from(
    { length: 18 },
    (_, i) =>
      `<li data-notification-id="${i + 3}"><a href="/org/repo/issues/${i + 3}">New thread ${i}</a></li>`,
  ).join('');
  await page.locator('#refresh').click();
  await page.locator('.row').filter({ hasText: 'New thread 0' }).waitFor();
  assert.equal(await page.getByText('Second thread').count(), 0);
  assert.equal(await first.count(), 0);
  const list = page.locator('#list');
  await list.evaluate((el) => (el.scrollTop = 125));
  await page.locator('#refresh').click();
  await spinner.waitFor({ state: 'hidden' });
  assert.equal(await list.evaluate((el) => el.scrollTop), 125);
  response = '<div>Unexpected response</div>';
  await page.locator('#refresh').click();
  await page.getByText(/Couldn’t refresh/).waitFor();
  assert.equal(await page.locator('.row').count(), 18);
  assert.equal(await spinner.isVisible(), false);
  response = '<div class="js-notifications-blankslate"></div>';
  await page.locator('#refresh').click();
  await page.getByText('You’re all caught up.').waitFor();
  response = '<li data-notification-id="3"><a href="https://example.org/">Bad link</a></li>';
  await page.locator('#refresh').click();
  await page.getByText(/format has changed/).waitFor();
  assert.equal(await page.locator('.row').count(), 0);
  await page.keyboard.press('Escape');
  await panel.waitFor({ state: 'detached' });
  await button.click();
  await page.waitForURL('https://github.com/notifications');
  assert.deepEqual(errors, []);
});

test('unread badge replaces the dot before hover and caps at 9+', async (t) => {
  const dir = join(process.cwd(), 'extension');
  const browser = await chromium.launchPersistentContext('', {
    channel: 'chromium',
    executablePath: process.env.CHROMIUM,
    args: ['--disable-extensions-except=' + dir, '--load-extension=' + dir],
  });
  t.after(() => browser.close());
  const page = await browser.newPage();
  page.setDefaultTimeout(4000);
  let count = 1;
  let fail = false;
  await page.route('**/*', (route) => {
    const url = new URL(route.request().url());
    if (url.pathname === '/notifications') {
      if (fail) return route.fulfill({ status: 503 });
      if (url.search) assert.equal(url.searchParams.get('query'), 'is:unread');
      const body = Array.from(
        { length: count + 1 },
        (_, i) =>
          `<li class="${i ? 'notification-unread' : 'notification-read'}" data-notification-id="${i}">
          <a href="/org/repo/issues/${i}">Thread ${i}</a></li>`,
      ).join('');
      return route.fulfill({ contentType: 'text/html', body });
    }
    return route.fulfill({
      contentType: 'text/html',
      body: `
      <style>.AppHeader-button--hasIndicator::before{content:"";display:block}</style>
      <header><a class="AppHeader-button AppHeader-button--hasIndicator" href="/notifications">Inbox<span class="mail-status unread"></span></a></header>`,
    });
  });
  const link = page.locator('header a');
  for (count of [1, 9, 10, 35, 0]) {
    await page.goto('https://github.com/org/repo');
    const expected = count > 9 ? '9+' : String(count);
    await page.locator(`a[data-inbox-hover-count="${expected}"]`).waitFor();
    const badge = await link.evaluate((el) => {
      const style = getComputedStyle(el, '::before');
      return [style.display, style.content];
    });
    assert.equal(badge[0], count ? 'grid' : 'none');
    if (count) assert.equal(badge[1], JSON.stringify(expected));
    assert.equal(await page.locator('.mail-status').isVisible(), false);
  }
  fail = true;
  await link.evaluate((el) => el.setAttribute('data-notification-indicator', 'icon'));
  await page.locator('header a:not([data-inbox-hover-count])').waitFor();
  assert.equal(await link.evaluate((el) => getComputedStyle(el, '::before').display), 'block');
});

test('hover and keyboard actions submit only the selected notification', async (t) => {
  const page = await previewPage(t);
  let saved = false;
  let done = false;
  let fail = true;
  let revision = 0;
  const posts = [];
  function thread(id) {
    const forms = ['archive', 'unsubscribe', 'star', 'unstar']
      .map(
        (op) => `
      <form method="post" action="/notifications/beta/${op}">
        <input type="hidden" name="authenticity_token" value="${op}-${revision}">
        <input type="hidden" name="notification_ids[]" value="${id === 3 ? 2 : id}">
        <button type="submit"></button>
      </form>`,
      )
      .join('');
    return `<li data-notification-id="${id}" class="notification-unread ${saved && id === 1 ? 'notification-starred' : ''}">
      <a class="notification-list-item-link" href="/org/repo/issues/${id}">Thread ${id}</a>
      <relative-time datetime="2026-01-01"></relative-time>
      ${forms}</li>`;
  }
  await page.route('**/*', async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (request.method() === 'POST') {
      const data = new URLSearchParams(request.postData());
      posts.push([url.pathname, data.getAll('notification_ids[]'), data.get('authenticity_token')]);
      if (fail) return route.fulfill({ status: 422 });
      saved = url.pathname.endsWith('/star');
      done = url.pathname.endsWith('/archive');
      return route.fulfill({ status: 204 });
    }
    if (url.pathname === '/notifications') {
      if (!url.search) revision++;
      return route.fulfill({
        contentType: 'text/html',
        body: (done ? '' : thread(1)) + thread(2) + thread(3),
      });
    }
    return route.fulfill({
      contentType: 'text/html',
      body: '<header style="text-align:right"><a id="AppHeader-notifications-button" href="/notifications">Inbox</a></header>',
    });
  });
  await page.goto('https://github.com/org/repo');
  await page.locator('header a').hover();
  const first = page.locator('.entry').first();
  await first.hover();
  await page.locator('#spinner').waitFor({ state: 'hidden' });
  const buttons = page.locator('.actions button');
  assert.equal(
    await buttons.evaluateAll(
      (nodes) =>
        nodes.filter((node) => getComputedStyle(node.parentElement).opacity === '1').length,
    ),
    3,
  );
  assert.equal(await page.locator('.entry').last().locator('button').count(), 0);
  assert.equal(await first.locator('time').isVisible(), false);
  const tip = page.locator('.action-tip:visible');
  for (const name of ['Mark as done', 'Unsubscribe', 'Save']) {
    const button = first.getByRole('button', { name, exact: true });
    await button.hover();
    assert.equal(await tip.textContent(), name);
    assert.equal(await button.getAttribute('title'), null);
    const label = await tip.boundingBox();
    const box = await button.boundingBox();
    const list = await page.locator('#list').boundingBox();
    assert.ok(label.y >= box.y + box.height);
    assert.ok(label.x >= list.x && label.x + label.width <= list.x + list.width);
  }
  const height = (await first.boundingBox()).height;
  await page.locator('.row').nth(1).hover();
  assert.equal(await tip.count(), 0);
  assert.equal(await first.locator('time').isVisible(), true);
  assert.equal((await first.boundingBox()).height, height);
  const list = page.locator('#list');
  await list.evaluate((el) => (el.style.maxHeight = '110px'));
  const lower = page.locator('.entry').nth(1).getByRole('button', { name: 'Save' });
  await lower.hover();
  const above = await tip.boundingBox();
  assert.ok(above.y + above.height < (await lower.boundingBox()).y);
  assert.ok(above.y >= (await list.boundingBox()).y);
  await list.evaluate((el) => el.style.removeProperty('max-height'));
  await page.locator('.row').nth(1).hover();
  assert.equal(posts.length, 0);
  await first.locator('a').focus();
  await page.keyboard.press('Tab');
  assert.equal(await first.locator('button:focus').getAttribute('aria-label'), 'Mark as done');
  assert.equal(await tip.textContent(), 'Mark as done');
  await page.keyboard.press('Tab');
  await page.keyboard.press('Enter');
  await page.getByRole('alert').waitFor();
  assert.equal(await first.isVisible(), true);
  assert.deepEqual(posts, [['/notifications/beta/unsubscribe', ['1'], 'unsubscribe-' + revision]]);
  fail = false;
  await first.hover();
  await first.getByRole('button', { name: 'Save', exact: true }).click();
  await first.getByRole('button', { name: 'Unsave' }).hover();
  assert.equal(await tip.textContent(), 'Unsave');
  await first.getByRole('button', { name: 'Unsave' }).click();
  await first.getByRole('button', { name: 'Save', exact: true }).waitFor();
  await first.getByRole('button', { name: 'Mark as done' }).click();
  await page.getByText('Thread 1').waitFor({ state: 'detached' });
  assert.deepEqual(
    posts.map((post) => post[0].split('/').pop()),
    ['unsubscribe', 'star', 'unstar', 'archive'],
  );
  await page.locator('header a[data-inbox-hover-count="2"]').waitFor();
  assert.equal(page.url(), 'https://github.com/org/repo');
});

test('optimistic removals survive refresh and roll back independently', async (t) => {
  const page = await previewPage(t);
  const pending = new Map();
  let archived = false;
  const thread = (id) => `<li data-notification-id="${id}">
    <a href="/org/repo/issues/${id}">Thread ${id}</a>
    <form method="post" action="/notifications/beta/${id === 2 ? 'unsubscribe' : 'archive'}">
      <input type="hidden" name="authenticity_token" value="token">
      <input type="hidden" name="notification_ids[]" value="${id}">
    </form></li>`;
  await page.route('**/*', async (route) => {
    const request = route.request();
    if (request.method() === 'POST') {
      pending.set(new URLSearchParams(request.postData()).get('notification_ids[]'), route);
      return;
    }
    const body =
      new URL(request.url()).pathname === '/notifications'
        ? (archived ? '' : thread(1)) + thread(2) + thread(3)
        : '<header><a id="AppHeader-notifications-button" href="/notifications">Inbox</a></header>';
    await route.fulfill({ contentType: 'text/html', body });
  });
  await page.goto('https://github.com/org/repo');
  await page.locator('header a').hover();
  const visible = page.locator('.row:visible');
  const spinner = page.locator('#spinner');
  await visible.first().waitFor();
  await spinner.waitFor({ state: 'hidden' });
  async function remove(name) {
    const first = page.locator('.entry:visible').first();
    await first.hover();
    await first.getByRole('button', { name }).click();
  }
  await remove('Mark as done');
  assert.equal(await visible.count(), 2);
  await remove('Unsubscribe');
  assert.equal(await visible.count(), 1);
  await page.locator('#refresh').click();
  await spinner.waitFor({ state: 'hidden' });
  assert.match(await visible.innerText(), /Thread 3/);
  archived = true;
  await pending.get('1').fulfill({ status: 204 });
  await page.getByText('Thread 1').waitFor({ state: 'detached' });
  await spinner.waitFor({ state: 'hidden' });
  assert.equal(await visible.count(), 1);
  await pending.get('2').fulfill({ status: 422 });
  const alert = page.getByRole('alert');
  await alert.waitFor();
  assert.match(await alert.innerText(), /Couldn’t unsubscribe/);
  assert.match(await visible.first().innerText(), /Thread 2/);
  assert.equal(await visible.count(), 2);
  await remove('Unsubscribe');
  await remove('Mark as done');
  await page.getByText('You’re all caught up.').waitFor();
  await pending.get('3').abort();
  await page.getByText(/Couldn’t mark as done/).waitFor();
  assert.match(await visible.innerText(), /Thread 3/);
  await page.keyboard.press('Escape');
  await page.locator('section').waitFor({ state: 'detached' });
  await pending.get('2').fulfill({ status: 500 });
  await page.getByText(/Couldn’t unsubscribe/).waitFor();
  await page.locator('header a').hover();
  await visible.first().waitFor();
  assert.equal(await visible.count(), 2);
});

test('GlobalNav inbox icon works without legacy header classes or an ID', async (t) => {
  const page = await previewPage(t);
  await page.route('**/*', (route) => {
    const body =
      new URL(route.request().url()).pathname === '/notifications'
        ? '<li class="notification-unread"><a href="/org/repo/issues/7">GlobalNav thread</a></li>'
        : `<header class="GlobalNav">
          <nav data-component="Breadcrumbs"><a href="/notifications">Notifications</a></nav>
          <a role="menuitem" href="/notifications"><svg class="octicon-inbox" width="16" height="16"></svg>Notifications</a>
          <a href="/notifications" aria-label="You have unread notifications" aria-describedby="inbox-tip">
            <svg class="octicon octicon-inbox" width="16" height="16"></svg>
          </a>
          <span id="inbox-tip" role="tooltip">You have unread notifications G N</span>
        </header>`;
    return route.fulfill({ contentType: 'text/html', body });
  });
  await page.goto('https://github.com/org/repo');
  const icon = page.locator('header a[aria-describedby]');
  await page.locator('header a[aria-label][data-inbox-hover-count="1"]').waitFor();
  assert.equal(await page.locator('[data-inbox-hover-count]').count(), 1);
  for (const link of await page.locator('nav a, [role="menuitem"]').all()) {
    await link.hover();
    await link.press('ArrowDown');
    await page.waitForTimeout(200);
    assert.equal(await page.locator('section').count(), 0);
  }
  await icon.locator('svg').hover();
  await page.getByText('GlobalNav thread').waitFor();
  assert.equal(await page.locator('#inbox-tip').isVisible(), false);
  await page.keyboard.press('Escape');
  await icon.press('ArrowDown');
  await page.getByText('GlobalNav thread').waitFor();
  await page.keyboard.press('Escape');

  // The header fallback should survive changes to Primer's classes and labels.
  await page.mouse.move(500, 300);
  await icon.evaluate((link) => {
    link.removeAttribute('aria-label');
    link.querySelector('svg').removeAttribute('class');
    link.setAttribute('href', '/notifications?query=is%3Aunread');
  });
  await icon.locator('svg').hover();
  await page.getByText('GlobalNav thread').waitFor();
});
