import assert from 'node:assert/strict';
import test from 'node:test';
import { DOMParser } from 'linkedom';
import { InboxError, parseInbox } from '../../src/inbox.ts';

globalThis.DOMParser = DOMParser;
globalThis.location = new URL('https://github.com/');

function thread(href) {
  return `<li class="notification-unread" data-notification-id="42">
    <a href="${href}"><span class="markdown-title">Fix  &lt;button&gt; spacing</span></a>
  </li>`;
}

test('extracts thread details and resolves relative pagination', () => {
  const inbox = parseInbox(
    thread('/org/repo/issues/1') + '<a rel="next" href="/notifications?page=2">Next</a>',
  );
  assert.deepEqual(inbox, {
    items: [
      {
        id: '42',
        title: 'Fix <button> spacing',
        context: 'org/repo',
        unread: true,
        date: null,
        actions: new Map(),
        href: 'https://github.com/org/repo/issues/1',
      },
    ],
    next: 'https://github.com/notifications?page=2',
  });
});

test('distinguishes an empty inbox from unexpected markup', () => {
  assert.deepEqual(parseInbox('<div class="js-notifications-blankslate"></div>'), {
    items: [],
    next: null,
  });
  assert.throws(() => parseInbox('<div>Unknown</div>'), InboxError);
});

test('rejects foreign or credentialed threads and ignores unrelated next links', () => {
  for (const href of ['//example.com', 'https://user@github.com/', 'http://[']) {
    assert.throws(() => parseInbox(thread(href)), InboxError);
  }
  for (const href of ['/settings', '//example.com/notifications']) {
    assert.equal(
      parseInbox(thread('/org/repo/issues/1') + `<a rel="next" href="${href}">Next</a>`).next,
      null,
    );
  }
});
