const paths = {
  'Mark as done': '/notifications/beta/archive',
  Unsubscribe: '/notifications/beta/unsubscribe',
  Save: '/notifications/beta/star',
  Unsave: '/notifications/beta/unstar',
} as const;

export type Action = keyof typeof paths;

export function readActions(row: HTMLElement) {
  const actions = new Map<Action, string>();
  const id = row.dataset.notificationId;
  if (!id) return actions;

  // GitHub includes both directions of a toggle, plus duplicate mobile forms.
  const names: Action[] = [
    'Mark as done',
    'Unsubscribe',
    row.classList.contains('notification-starred') ? 'Unsave' : 'Save',
  ];
  for (const name of names) {
    for (const form of row.querySelectorAll<HTMLFormElement>(`form[action="${paths[name]}"]`)) {
      if (form.method !== 'post') continue;
      const data = new FormData(form);
      const ids = data.getAll('notification_ids[]');
      const token = data.get('authenticity_token');
      if (ids.length === 1 && ids[0] === id && typeof token === 'string' && token) {
        actions.set(name, token);
        break;
      }
    }
  }
  return actions;
}

export async function submitAction(action: Action, id: string, token: string) {
  const response = await fetch(new URL(paths[action], location.origin), {
    method: 'POST',
    body: new URLSearchParams({ authenticity_token: token, 'notification_ids[]': id }),
    mode: 'same-origin',
    credentials: 'same-origin',
    headers: { 'X-Requested-With': 'XMLHttpRequest' },
    signal: AbortSignal.timeout(12000),
  });
  if (!response.ok || ['/login', '/session'].includes(new URL(response.url).pathname))
    throw new Error('Notification update failed');
}
