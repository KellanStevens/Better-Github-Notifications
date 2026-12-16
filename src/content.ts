import { installBadge } from './badge';
import { inboxURL, fetchInbox, InboxError, type InboxItem } from './inbox';
import { createPanel, row } from './panel';
import { watchTooltip } from './tooltip';

const selector = [
  'a#notification-indicator',
  'a.AppHeader-button[href="/notifications"]',
  ...['header', '.AppHeader', '.GlobalNav', '[role="banner"]'].flatMap((scope) =>
    [
      'a[href="/notifications"]',
      'a[href^="/notifications?"]',
      'a[href="https://github.com/notifications"]',
    ].map((link) => scope + ' ' + link),
  ),
].join(',');

const syncBadge = installBadge(selector);

function inboxButton(target: EventTarget | null) {
  return target instanceof Element ? target.closest<HTMLAnchorElement>(selector) : null;
}

const { host, root, refresh, more, status, rows, list, spinner } = createPanel();
let trigger: HTMLAnchorElement | null = null;
let openTimer: number | undefined;
let closeTimer: number | undefined;
let next: string | null = null;
let account: string | undefined;
let generation = 0;
let loading = false;
let pendingRefresh = false;
let loadedPages = 0;
const rendered = new Map<string, { item: InboxItem; link: HTMLAnchorElement }>();

rows.addEventListener('click', (event) => {
  if (event.target instanceof Element && event.target.closest('a')) close();
});

// Keep untouched links in place so focus and scroll survive a background check.
function reconcile(items: InboxItem[], append: boolean) {
  const incoming = new Map(items.map((item) => [item.id, item]));
  if (!append) {
    for (const [id, entry] of rendered) {
      if (!incoming.has(id)) {
        entry.link.remove();
        rendered.delete(id);
      }
    }
  }
  let cursor = append ? null : rows.firstElementChild;
  for (const [id, item] of incoming) {
    const existing = rendered.get(id);
    if (append && existing) continue;
    let link = existing?.link;
    if (!link || JSON.stringify(existing?.item) !== JSON.stringify(item)) {
      link = row(item);
      const focused = existing && root.activeElement === existing.link;
      if (existing?.link === cursor) cursor = link;
      existing?.link.replaceWith(link);
      if (focused) link.focus({ preventScroll: true });
      rendered.set(id, { item, link });
    }
    if (link !== cursor) rows.insertBefore(link, cursor);
    cursor = link.nextElementSibling;
  }
}

async function load(mode: 'prefetch' | 'refresh' | 'more') {
  if (loading) {
    if (mode === 'refresh') pendingRefresh = true;
    return;
  }
  const append = mode === 'more';
  const url = append ? next : inboxURL;
  if (!url) return;
  const current = generation;
  loading = true;
  refresh.disabled = more.disabled = true;
  spinner.hidden = false;
  list.setAttribute('aria-busy', 'true');
  if (!loadedPages) status.textContent = 'Loading notifications…';
  try {
    const page = await fetchInbox(url);
    if (current !== generation) return;
    const items = [...page.items];
    let following = page.next;
    const visited = new Set([url]);
    // Refresh the range the user already expanded, without dropping older rows.
    while (!append && following && visited.size < loadedPages && !visited.has(following)) {
      visited.add(following);
      const older = await fetchInbox(following);
      if (current !== generation) return;
      items.push(...older.items);
      following = older.next;
    }
    reconcile(items, append);
    loadedPages = append ? loadedPages + 1 : visited.size;
    next = following && !visited.has(following) ? following : null;
    if (mode === 'refresh') syncBadge(items, Boolean(next));
    status.textContent = rendered.size ? '' : 'You’re all caught up.';
  } catch (error) {
    if (current !== generation) return;
    status.textContent = rendered.size
      ? 'Couldn’t refresh. Showing saved notifications.'
      : error instanceof InboxError
        ? error.message
        : 'Couldn’t load notifications. Try refreshing.';
  } finally {
    if (current === generation) {
      loading = false;
      refresh.disabled = more.disabled = false;
      more.hidden = !next;
      spinner.hidden = true;
      list.setAttribute('aria-busy', 'false');
      if (pendingRefresh) {
        pendingRefresh = false;
        void load('refresh');
      }
    }
  }
}
refresh.onclick = () => load('refresh');
more.onclick = () => load('more');

function checkAccount() {
  const login = document.querySelector<HTMLMetaElement>('meta[name="user-login"]')?.content;
  if (account === login) return;
  account = login;
  generation++;
  loading = pendingRefresh = false;
  loadedPages = 0;
  next = null;
  more.hidden = true;
  rows.replaceChildren();
  rendered.clear();
  list.scrollTop = 0;
}

function prefetch() {
  checkAccount();
  if (!loadedPages && !loading && document.querySelector(selector)) void load('prefetch');
}
prefetch();
document.addEventListener('turbo:load', prefetch);

function position() {
  if (!trigger) return;
  const box = trigger.getBoundingClientRect();
  if (!trigger.isConnected || box.bottom <= 0 || box.top >= innerHeight) return close();
  host.style.right =
    Math.max(12, Math.min(innerWidth - box.right, innerWidth - host.offsetWidth - 12)) + 'px';
  host.style.top = box.bottom + 8 + 'px';
  host.style.maxHeight = Math.min(510, innerHeight - box.bottom - 24) + 'px';
}
function open(button: HTMLAnchorElement) {
  clearTimeout(openTimer);
  if (!button.isConnected) return;
  clearTimeout(closeTimer);
  trigger = button;
  checkAccount();
  if (host.isConnected) return;
  document.body.append(host);
  position();
  void load('refresh');
}
function close() {
  clearTimeout(openTimer);
  clearTimeout(closeTimer);
  host.remove();
  trigger = null;
}
function leave() {
  clearTimeout(openTimer);
  clearTimeout(closeTimer);
  closeTimer = setTimeout(() => {
    if (
      !host.matches(':hover') &&
      !root.activeElement?.matches(':focus-visible') &&
      !trigger?.matches(':hover')
    )
      close();
  }, 200);
}
document.addEventListener('pointerover', (event) => {
  const button = inboxButton(event.target);
  if (
    !button ||
    event.pointerType === 'touch' ||
    (event.relatedTarget instanceof Node && button.contains(event.relatedTarget))
  )
    return;
  watchTooltip(button);
  clearTimeout(closeTimer);
  clearTimeout(openTimer);
  openTimer = setTimeout(() => open(button), 135);
});
document.addEventListener('pointerout', (event) => {
  const button = inboxButton(event.target);
  if (button && !(event.relatedTarget instanceof Node && button.contains(event.relatedTarget)))
    leave();
});
host.onpointerenter = () => clearTimeout(closeTimer);
host.onpointerleave = leave;
host.addEventListener('focusout', leave);
document.addEventListener(
  'pointerdown',
  (event) => {
    if (event.target !== host) close();
  },
  true,
);
document.addEventListener('keydown', (event) => {
  const button = inboxButton(event.target);
  if (button && event.key === 'ArrowDown') {
    event.preventDefault();
    open(button);
    root.querySelector<HTMLAnchorElement>('.row, footer a')?.focus();
  } else if (trigger && event.key === 'Escape') {
    if (root.activeElement) trigger.focus();
    close();
  }
});
window.addEventListener('resize', () => trigger && position());
window.addEventListener('scroll', () => trigger && position(), true);
document.addEventListener('turbo:before-render', close);
window.addEventListener('pagehide', close);
