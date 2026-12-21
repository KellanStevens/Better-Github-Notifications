import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { once } from 'node:events';
import { setTimeout as delay } from 'node:timers/promises';

// Use Firefox's WebDriver BiDi endpoint to exercise the actual unsigned ZIP.
test(
  'Firefox loads the packaged add-on and refreshes the inbox on hover',
  { timeout: 30000 },
  async (t) => {
    const profile = await mkdtemp(join(tmpdir(), 'bgn-firefox-'));
    const firefox = spawn(
      process.env.FIREFOX ||
        (process.platform === 'darwin'
          ? '/Applications/Firefox.app/Contents/MacOS/firefox'
          : 'firefox'),
      [
        '--headless',
        '--no-remote',
        '--profile',
        profile,
        '--remote-debugging-port',
        '0',
        'about:blank',
      ],
    );
    t.after(async () => {
      if (firefox.pid && firefox.exitCode === null) {
        firefox.kill();
        await once(firefox, 'exit');
      }
      await rm(profile, { recursive: true, force: true, maxRetries: 3 });
    });
    const endpoint = await new Promise((resolve, reject) => {
      firefox.on('error', reject);
      firefox.on('exit', () => reject(new Error('Firefox exited during startup')));
      firefox.stderr.on('data', (data) => {
        const match = data.toString().match(/WebDriver BiDi listening on (ws:\/\/\S+)/);
        if (match) resolve(match[1]);
      });
    });
    const socket = new WebSocket(endpoint + '/session');
    t.after(() => socket.close());
    await once(socket, 'open');
    let id = 0;
    const pending = new Map();
    function send(method, params = {}) {
      return new Promise((resolve, reject) => {
        pending.set(++id, { resolve, reject });
        socket.send(JSON.stringify({ id, method, params }));
      });
    }
    const saveForm = `<form method="post" action="/notifications/beta/star">
      <input type="hidden" name="notification_ids[]" value="1">
      <input type="hidden" name="authenticity_token" value="token">
    </form>`;
    let checks = 0;
    const posts = [];
    socket.onmessage = ({ data }) => {
      const msg = JSON.parse(data);
      const request = pending.get(msg.id);
      if (request) {
        pending.delete(msg.id);
        if (msg.error) request.reject(new Error(msg.message));
        else request.resolve(msg.result);
      }
      if (msg.method !== 'network.beforeRequestSent' || !msg.params.isBlocked) return;
      const { url, request: token } = msg.params.request;
      if (msg.params.request.method === 'POST') posts.push(url);
      const inbox = url.includes('/notifications');
      if (url === 'https://github.com/notifications') checks++;
      const body = inbox
        ? '<li class="notification-unread" data-notification-id="1"><a href="/org/repo/issues/7">Firefox thread</a></li>'
        : '<header><a id="notification-indicator" style="display:block;width:80px;height:30px" href="/notifications">Inbox</a></header>';
      void send('network.provideResponse', {
        request: token,
        statusCode: 200,
        headers: [{ name: 'Content-Type', value: { type: 'string', value: 'text/html' } }],
        body: {
          type: 'string',
          value: inbox && !posts.length ? body.replace('</li>', saveForm + '</li>') : body,
        },
      });
    };
    await send('session.new', { capabilities: {} });
    const result = await send('webExtension.install', {
      extensionData: {
        type: 'archivePath',
        path: resolve('dist/better-github-notifications-firefox.zip'),
      },
    });
    assert.equal(result.extension, 'better-github-notifications@kellanstevens.github.io');
    const {
      contexts: [{ context }],
    } = await send('browsingContext.getTree');
    await send('session.subscribe', { events: ['network.beforeRequestSent'] });
    await send('network.addIntercept', {
      phases: ['beforeRequestSent'],
      urlPatterns: [{ type: 'pattern', protocol: 'https', hostname: 'github.com' }],
    });
    await send('browsingContext.navigate', {
      context,
      url: 'https://github.com/org/repo',
      wait: 'complete',
    });
    async function waitForChecks(expected) {
      for (let i = 0; i < 60 && checks < expected; i++) await delay(75);
      assert.equal(checks, expected);
    }
    async function waitFor(expression) {
      for (let i = 0; i < 60; i++) {
        const { result } = await send('script.evaluate', {
          expression,
          target: { context },
          awaitPromise: false,
        });
        if (result?.value === true) return;
        await delay(75);
      }
      assert.fail('Timed out waiting for ' + expression + ' after ' + checks + ' inbox checks');
    }
    await waitFor(`document.querySelector('header a')?.dataset.inboxHoverCount === '1'`);
    await waitFor(`document.body.children.length===1`);
    await waitForChecks(1);
    await send('input.performActions', {
      context,
      actions: [{ type: 'pointer', id: 'mouse', actions: [{ type: 'pointerMove', x: 24, y: 20 }] }],
    });
    await waitFor('document.body.lastElementChild.offsetHeight > 100');
    await waitFor(`document.body.lastElementChild.tagName==='DIV'`);
    await waitForChecks(2);
    // Move across the thread to its Save button in the packaged closed shadow root.
    await send('input.performActions', {
      context,
      actions: [
        {
          type: 'pointer',
          id: 'mouse',
          actions: [
            { type: 'pointerMove', x: 160, y: 120 },
            { type: 'pointerMove', x: 376, y: 116 },
            { type: 'pointerDown', button: 0 },
            { type: 'pointerUp', button: 0 },
          ],
        },
      ],
    });
    await waitForChecks(3);
    assert.deepEqual(posts, ['https://github.com/notifications/beta/star']);

    await send('input.performActions', {
      context,
      actions: [
        {
          type: 'key',
          id: 'keyboard',
          actions: [
            { type: 'keyDown', value: '\uE00C' },
            { type: 'keyUp', value: '\uE00C' },
          ],
        },
      ],
    });
    await waitFor('document.body.children.length===1');
    await send('script.evaluate', {
      expression: "document.querySelector('header a').focus()",
      target: { context },
      awaitPromise: false,
    });
    // ArrowDown focuses the first thread. Enter should follow its actual GitHub URL.
    await send('input.performActions', {
      context,
      actions: [
        {
          type: 'key',
          id: 'keyboard',
          actions: ['\uE015', '\uE007'].flatMap((value) => [
            { type: 'keyDown', value },
            { type: 'keyUp', value },
          ]),
        },
      ],
    });
    await waitFor("location.pathname === '/org/repo/issues/7'");
  },
);
