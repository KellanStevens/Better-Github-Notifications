import { readActions } from './actions.ts';

export interface InboxItem {
  id: string;
  actions: ReturnType<typeof readActions>;
  href: string;
  title: string;
  context: string;
  unread: boolean;
  date: string | null;
}

interface InboxPage {
  items: InboxItem[];
  next: string | null;
}

export class InboxError extends Error {}

export const inboxURL = 'https://github.com/notifications';

function githubLink(anchor: Element | null): URL | undefined {
  const href = anchor?.getAttribute('href');
  if (!href) return;
  try {
    const url = new URL(href, inboxURL);
    if (url.origin === location.origin && !url.username && !url.password) return url;
  } catch {
    // Ignore malformed links.
  }
}

export function parseInbox(html: string): InboxPage {
  // Keep fetched markup inert. Never insert fetched elements into the panel.
  const page = new DOMParser().parseFromString(html, 'text/html');
  const rows = page.querySelectorAll<HTMLElement>(
    '.notifications-list-item, li[data-notification-id], .notification-read, .notification-unread',
  );
  const items: InboxItem[] = [];
  const clean = (node: Element | null) => node?.textContent?.replace(/\s+/g, ' ').trim();
  for (const row of rows) {
    const link =
      row.querySelector('a.notification-list-item-link, a:has(.markdown-title)') ||
      row.querySelector('a[href]:not(.avatar)');
    const url = githubLink(link);
    const title =
      clean(row.querySelector('.markdown-title, .notification-list-item-title')) || clean(link);
    if (!url || !title) throw new InboxError('GitHub’s inbox format has changed.');
    items.push({
      actions: readActions(row),
      id: row.dataset.notificationId || url.href,
      href: url.href,
      title,
      context:
        clean(row.querySelector('p.f6, .notification-list-item-repository')) ||
        url.pathname.split('/').slice(1, 3).join('/'),
      unread: row.classList.contains('notification-unread'),
      date: row.querySelector('relative-time, time')?.getAttribute('datetime') ?? null,
    });
  }
  if (
    !items.length &&
    !page.querySelector('.js-notifications-blankslate, .notifications-list .blankslate')
  ) {
    throw new InboxError('Couldn’t read the GitHub inbox.');
  }
  const next = githubLink(
    page.querySelector('a[rel~="next"], a.next_page, a[aria-label="Next Page"]'),
  );
  return { items, next: next?.pathname === '/notifications' ? next.href : null };
}

export async function fetchInbox(url: string): Promise<InboxPage> {
  const response = await fetch(url, {
    credentials: 'same-origin',
    mode: 'same-origin',
    cache: 'no-store',
    signal: AbortSignal.timeout(12000),
  });
  if (new URL(response.url).pathname === '/login')
    throw new InboxError('Sign in to GitHub to view your inbox.');
  if (!response.ok)
    throw new InboxError('GitHub returned ' + response.status + '. Try again later.');
  return parseInbox(await response.text());
}
