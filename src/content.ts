import { submitAction, type Action } from './actions';
import { installBadge } from './badge';
import { inboxURL, fetchInbox, InboxError, type InboxItem } from './inbox';
import { createPanel, row } from './panel';
import { watchTooltip } from './tooltip';

// The Notifications breadcrumb and navigation menus also link to /notifications.
const inboxHref =
  ':is([href="/notifications"], [href^="/notifications?"], [href="https://github.com/notifications"])';
const selector = [
  'a#global-nav-notifications-button',
  'a#AppHeader-notifications-button',
  'a#notification-indicator',
  'a[data-target~="notification-indicator.link"]',
  `a.AppHeader-button${inboxHref}`,
  // GlobalNav can omit the ID. Match header icons without relying on Primer classes or labels.
  `:is(header, .GlobalNav, .AppHeader, [role="banner"]) a${inboxHref}:has(svg)` +
    ':not([role="menuitem"], [role="menu"] a, [data-component="Breadcrumbs"] a, context-region-crumb a)',
].join(',');

const syncBadge = installBadge(selector);

function inboxButton(target: EventTarget | null) {
  return target instanceof Element ? target.closest<HTMLAnchorElement>(selector) : null;
}

const { host, root, refresh, more, status, rows, list, spinner, showError, toast } = createPanel();
let trigger: HTMLAnchorElement | null = null;
let openTimer: number | undefined;
let closeTimer: number | undefined;
let next: string | null = null;
let account: string | undefined;
let generation = 0;
let loading = false;
let pendingRefresh = false;
let loadedPages = 0;
let removalRevision = 0;
const rendered = new Map<string, { item: InboxItem; element: HTMLElement }>();

rows.addEventListener('click', (event) => {
  if (event.target instanceof Element && event.target.closest('a')) close();
});

// Keep untouched links in place so focus and scroll survive a background check.
function reconcile(items: InboxItem[], append: boolean) {
  const incoming = new Map(items.map((item) => [item.id, item]));
  if (!append) {
    for (const [id, entry] of rendered) {
      if (!incoming.has(id) && !entry.element.hidden) {
        entry.element.remove();
        rendered.delete(id);
      }
    }
  }
  let cursor = append ? null : rows.firstElementChild;
  for (const [id, item] of incoming) {
    const existing = rendered.get(id);
    if (append && existing) continue;
    // A hidden row reserves its position until GitHub confirms the removal.
    while (cursor?.hasAttribute('hidden')) cursor = cursor.nextElementSibling;
    if (existing?.element.hidden) continue;
    let element = existing?.element;
    if (
      !element ||
      !existing ||
      JSON.stringify(existing.item) !== JSON.stringify(item) ||
      [...existing.item.actions.keys()].join() !== [...item.actions.keys()].join()
    ) {
      element = row(item, (action) => void act(id, action));
      const focused = existing?.element.contains(root.activeElement);
      if (existing?.element === cursor) cursor = element;
      existing?.element.replaceWith(element);
      if (focused) element.querySelector('a')?.focus({ preventScroll: true });
    }
    // Keep fresh form tokens even when the visible row hasn't changed.
    rendered.set(id, { item, element });
    if (element !== cursor) rows.insertBefore(element, cursor);
    cursor = element.nextElementSibling;
  }
}

async function act(id: string, action: Action) {
  checkAccount();
  const entry = rendered.get(id);
  const token = entry?.item.actions.get(action);
  if (!entry || !token || entry.element.hasAttribute('aria-busy')) return;
  const current = generation;
  const { element } = entry;
  const removing = action === 'Mark as done' || action === 'Unsubscribe';
  element.setAttribute('aria-busy', 'true');
  if (removing) {
    const keyboard =
      root.activeElement?.matches(':focus-visible') && element.contains(root.activeElement);
    element.hidden = true;
    if (keyboard) {
      const links = [...rows.querySelectorAll<HTMLAnchorElement>('.entry:not([hidden]) > a')];
      const following = links.find(
        (link) => element.compareDocumentPosition(link) & Node.DOCUMENT_POSITION_FOLLOWING,
      );
      (following ?? links.at(-1) ?? refresh).focus({ preventScroll: true });
    }
    updateEmptyState();
  }
  try {
    await submitAction(action, id, token);
    if (current !== generation) return;
    if (removing) {
      removalRevision++;
      element.remove();
      rendered.delete(id);
    }
    await load('refresh');
  } catch {
    if (current !== generation) return;
    if (removing) {
      element.hidden = false;
      updateEmptyState();
    }
    showError(
      action === 'Mark as done'
        ? 'Couldn’t mark as done. Notification restored.'
        : action === 'Unsubscribe'
          ? 'Couldn’t unsubscribe. Notification restored.'
          : 'Couldn’t update this notification. Try again.',
    );
  } finally {
    element.removeAttribute('aria-busy');
  }
}

function updateEmptyState() {
  status.textContent =
    rows.querySelector('.entry:not([hidden])') || next ? '' : 'You’re all caught up.';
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
  const revision = removalRevision;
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
    // A successful removal already queued a newer refresh.
    if (revision !== removalRevision) return;
    reconcile(items, append);
    loadedPages = append ? loadedPages + 1 : visited.size;
    next = following && !visited.has(following) ? following : null;
    if (mode === 'refresh') syncBadge(items, Boolean(next));
    updateEmptyState();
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
  toast.remove();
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
    root.querySelector<HTMLAnchorElement>('.entry:not([hidden]) .row, footer a')?.focus();
  } else if (trigger && event.key === 'Escape') {
    if (root.activeElement) trigger.focus();
    close();
  }
});
window.addEventListener('resize', () => trigger && position());
window.addEventListener('scroll', () => trigger && position(), true);
document.addEventListener('turbo:before-render', close);
window.addEventListener('pagehide', close);
