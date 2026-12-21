import type { Action } from './actions';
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
  // Keep failures visible even if the pointer has already left the preview.
  const toast = document.createElement('div');
  toast.className = 'notification-toast';
  const message = document.createElement('div');
  message.setAttribute('role', 'alert');
  toast.attachShadow({ mode: 'closed' }).append(style.cloneNode(true), message);
  let toastTimer: number | undefined;
  function showError(text: string) {
    clearTimeout(toastTimer);
    document.body.append(toast);
    message.textContent = text;
    toastTimer = setTimeout(() => toast.remove(), 5000);
  }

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
    showError,
    toast,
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

const icons = {
  'Mark as done': 'M2.5 8.5 6 12l7.5-8',
  Unsubscribe: 'M2 2l12 12M5 3.2A4.5 4.5 0 0 1 12.5 6v2M3.5 6v2L2 11h7M6.5 13.5a2 2 0 0 0 3 0',
  Save: 'M4 2h8v12l-4-3-4 3z',
  Unsave: 'M4 2h8v12l-4-3-4 3z',
};

function actionButton(action: Action, onAction: (action: Action) => void) {
  const button = document.createElement('button');
  button.setAttribute('aria-label', action);
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 16 16');
  svg.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS(svg.namespaceURI, 'path');
  path.setAttribute('d', icons[action]);
  if (action === 'Unsave') path.setAttribute('fill', 'currentColor');
  svg.append(path);
  const tip = document.createElement('span');
  tip.className = 'action-tip';
  tip.setAttribute('aria-hidden', 'true');
  tip.textContent = action;
  button.append(svg, tip);

  function positionTip() {
    const list = button.closest('#list');
    if (!list) return;
    const bounds = list.getBoundingClientRect();
    const box = button.getBoundingClientRect();
    tip.classList.toggle('above', box.bottom + 4 + tip.offsetHeight > bounds.bottom);
  }
  button.onpointerenter = button.onfocus = positionTip;
  button.onclick = () => onAction(action);
  return button;
}

export function row(item: InboxItem, onAction: (action: Action) => void) {
  const entry = document.createElement('div');
  entry.className = 'entry';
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
  entry.append(link);
  if (item.actions.size) {
    const actions = document.createElement('div');
    actions.className = 'actions';
    for (const action of item.actions.keys()) actions.append(actionButton(action, onAction));
    entry.append(actions);
  }
  return entry;
}
