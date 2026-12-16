import { fetchInbox, inboxURL, type InboxItem } from './inbox';

const unreadURL = inboxURL + '?query=is%3Aunread';
const refreshInterval = 60_000;

function unreadCount(items: InboxItem[]) {
  return new Set(items.filter((item) => item.unread).map((item) => item.id)).size;
}

export function installBadge(selector: string) {
  let button: HTMLAnchorElement | null = null;
  let revision = 0;
  let lastCheck = 0;

  function display(count: number) {
    if (!button) return;
    button.dataset.inboxHoverCount = count > 9 ? '9+' : String(count);
  }

  async function refresh(force = false) {
    const current = document.querySelector<HTMLAnchorElement>(selector);
    if (current !== button) {
      revision++;
      observer.disconnect();
      button = current;
      lastCheck = 0;
      if (button)
        observer.observe(button, {
          attributes: true,
          attributeOldValue: true,
          attributeFilter: ['class', 'data-notification-indicator'],
          subtree: true,
        });
    }
    if (!button || document.hidden || (!force && Date.now() - lastCheck < refreshInterval)) return;
    lastCheck = Date.now();
    const request = ++revision;
    try {
      // Only the first ten distinct unread threads matter for the capped badge.
      const page = await fetchInbox(unreadURL);
      if (request !== revision) return;
      display(unreadCount(page.items));
    } catch {
      // Let GitHub show its own indicator when the count is unavailable.
      if (request === revision) delete button.dataset.inboxHoverCount;
    }
  }

  const observer = new MutationObserver((changes) => {
    const changed = changes.some(({ target, attributeName, oldValue }) => {
      if (!(target instanceof Element)) return false;
      if (attributeName === 'data-notification-indicator')
        return target.getAttribute(attributeName) !== oldValue;
      const indicator = target === button ? 'AppHeader-button--hasIndicator' : 'unread';
      return (
        target.classList.contains(indicator) !== (oldValue ?? '').split(/\s+/).includes(indicator)
      );
    });
    if (changed) void refresh(true);
  });
  document.addEventListener('turbo:load', () => void refresh());
  document.addEventListener('visibilitychange', () => void refresh());
  window.addEventListener('pageshow', () => void refresh());
  window.setInterval(() => void refresh(), refreshInterval);
  void refresh();

  return function syncInbox(items: InboxItem[], hasMore: boolean) {
    const count = unreadCount(items);
    if (hasMore && count < 10) {
      // A mixed page can omit older unread threads.
      void refresh(true);
    } else {
      revision++;
      display(count);
    }
  };
}
