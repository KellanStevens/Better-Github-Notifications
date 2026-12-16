import type { InboxItem } from './inbox';
import styles from './panel.css';
import markup from './panel.html';

export function createPanel() {
  const host = document.createElement('div');
  const root = host.attachShadow({ mode: 'closed' });
  const style = document.createElement('style');
  style.textContent = styles;
  const panel = new DOMParser().parseFromString(markup, 'text/html');
  root.append(style, ...panel.body.children);
  function get(id: string) {
    const element = root.getElementById(id);
    if (!element) throw new Error('Missing panel element ' + id);
    return element;
  }
  function button(id: string) {
    const element = get(id);
    if (!(element instanceof HTMLButtonElement)) throw new Error('Expected a button');
    return element;
  }
  return {
    host,
    root,
    refresh: button('refresh'),
    more: button('more'),
    status: get('status'),
    spinner: get('spinner'),
    rows: get('rows'),
    list: get('list'),
  };
}

function age(date: string) {
  const seconds = Math.floor((Date.now() - Date.parse(date)) / 1000);
  for (const [unit, size] of [
    ['y', 31536000],
    ['mo', 2592000],
    ['d', 86400],
    ['h', 3600],
    ['m', 60],
  ] as const) {
    if (seconds >= size) return Math.floor(seconds / size) + unit;
  }
  return 'now';
}

export function row(item: InboxItem) {
  const link = document.createElement('a');
  link.className = item.unread ? 'row unread' : 'row';
  link.href = item.href;
  const meta = document.createElement('div');
  meta.className = 'meta';
  const context = document.createElement('span');
  context.className = 'context';
  context.textContent = item.context;
  meta.append(context);
  if (item.date && Number.isFinite(Date.parse(item.date))) {
    const time = document.createElement('time');
    time.dateTime = item.date;
    time.title = new Date(item.date).toLocaleString();
    time.textContent = age(item.date);
    meta.append(time);
  }
  link.append(meta, item.title);
  if (item.unread) link.setAttribute('aria-label', 'Unread, ' + item.context + ', ' + item.title);
  return link;
}
