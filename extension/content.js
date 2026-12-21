"use strict";
(() => {
  // src/actions.ts
  var paths = {
    "Mark as done": "/notifications/beta/archive",
    Unsubscribe: "/notifications/beta/unsubscribe",
    Save: "/notifications/beta/star",
    Unsave: "/notifications/beta/unstar"
  };
  function readActions(row2) {
    const actions = /* @__PURE__ */ new Map();
    const id = row2.dataset.notificationId;
    if (!id) return actions;
    const names = [
      "Mark as done",
      "Unsubscribe",
      row2.classList.contains("notification-starred") ? "Unsave" : "Save"
    ];
    for (const name of names) {
      for (const form of row2.querySelectorAll(`form[action="${paths[name]}"]`)) {
        if (form.method !== "post") continue;
        const data = new FormData(form);
        const ids = data.getAll("notification_ids[]");
        const token = data.get("authenticity_token");
        if (ids.length === 1 && ids[0] === id && typeof token === "string" && token) {
          actions.set(name, token);
          break;
        }
      }
    }
    return actions;
  }
  async function submitAction(action, id, token) {
    const response = await fetch(new URL(paths[action], location.origin), {
      method: "POST",
      body: new URLSearchParams({ authenticity_token: token, "notification_ids[]": id }),
      mode: "same-origin",
      credentials: "same-origin",
      headers: { "X-Requested-With": "XMLHttpRequest" },
      signal: AbortSignal.timeout(12e3)
    });
    if (!response.ok || ["/login", "/session"].includes(new URL(response.url).pathname))
      throw new Error("Notification update failed");
  }

  // src/inbox.ts
  var InboxError = class extends Error {
  };
  var inboxURL = "https://github.com/notifications";
  function githubLink(anchor) {
    const href = anchor?.getAttribute("href");
    if (!href) return;
    try {
      const url = new URL(href, inboxURL);
      if (url.origin === location.origin && !url.username && !url.password) return url;
    } catch {
    }
  }
  function parseInbox(html) {
    const page = new DOMParser().parseFromString(html, "text/html");
    const rows2 = page.querySelectorAll(
      ".notifications-list-item, li[data-notification-id], .notification-read, .notification-unread"
    );
    const items = [];
    const clean = (node) => node?.textContent?.replace(/\s+/g, " ").trim();
    for (const row2 of rows2) {
      const link = row2.querySelector("a.notification-list-item-link, a:has(.markdown-title)") || row2.querySelector("a[href]:not(.avatar)");
      const url = githubLink(link);
      const title = clean(row2.querySelector(".markdown-title, .notification-list-item-title")) || clean(link);
      if (!url || !title) throw new InboxError("GitHub\u2019s inbox format has changed.");
      items.push({
        actions: readActions(row2),
        id: row2.dataset.notificationId || url.href,
        href: url.href,
        title,
        context: clean(row2.querySelector("p.f6, .notification-list-item-repository")) || url.pathname.split("/").slice(1, 3).join("/"),
        unread: row2.classList.contains("notification-unread"),
        date: row2.querySelector("relative-time, time")?.getAttribute("datetime") ?? null
      });
    }
    if (!items.length && !page.querySelector(".js-notifications-blankslate, .notifications-list .blankslate")) {
      throw new InboxError("Couldn\u2019t read the GitHub inbox.");
    }
    const next2 = githubLink(
      page.querySelector('a[rel~="next"], a.next_page, a[aria-label="Next Page"]')
    );
    return { items, next: next2?.pathname === "/notifications" ? next2.href : null };
  }
  async function fetchInbox(url) {
    const response = await fetch(url, {
      credentials: "same-origin",
      mode: "same-origin",
      cache: "no-store",
      signal: AbortSignal.timeout(12e3)
    });
    if (new URL(response.url).pathname === "/login")
      throw new InboxError("Sign in to GitHub to view your inbox.");
    if (!response.ok)
      throw new InboxError("GitHub returned " + response.status + ". Try again later.");
    return parseInbox(await response.text());
  }

  // src/badge.ts
  var unreadURL = inboxURL + "?query=is%3Aunread";
  var refreshInterval = 6e4;
  function unreadCount(items) {
    return new Set(items.filter((item) => item.unread).map((item) => item.id)).size;
  }
  function installBadge(selector2) {
    let button = null;
    let revision = 0;
    let lastCheck = 0;
    function display(count) {
      if (!button) return;
      button.dataset.inboxHoverCount = count > 9 ? "9+" : String(count);
    }
    async function refresh2(force = false) {
      const current = document.querySelector(selector2);
      if (current !== button) {
        revision++;
        observer.disconnect();
        button = current;
        lastCheck = 0;
        if (button)
          observer.observe(button, {
            attributes: true,
            attributeOldValue: true,
            attributeFilter: ["class", "data-notification-indicator"],
            subtree: true
          });
      }
      if (!button || document.hidden || !force && Date.now() - lastCheck < refreshInterval) return;
      lastCheck = Date.now();
      const request = ++revision;
      try {
        const page = await fetchInbox(unreadURL);
        if (request !== revision) return;
        display(unreadCount(page.items));
      } catch {
        if (request === revision) delete button.dataset.inboxHoverCount;
      }
    }
    const observer = new MutationObserver((changes) => {
      const changed = changes.some(({ target, attributeName, oldValue }) => {
        if (!(target instanceof Element)) return false;
        if (attributeName === "data-notification-indicator")
          return target.getAttribute(attributeName) !== oldValue;
        const indicator = target === button ? "AppHeader-button--hasIndicator" : "unread";
        return target.classList.contains(indicator) !== (oldValue ?? "").split(/\s+/).includes(indicator);
      });
      if (changed) void refresh2(true);
    });
    document.addEventListener("turbo:load", () => void refresh2());
    document.addEventListener("visibilitychange", () => void refresh2());
    window.addEventListener("pageshow", () => void refresh2());
    window.setInterval(() => void refresh2(), refreshInterval);
    void refresh2();
    return function syncInbox(items, hasMore) {
      const count = unreadCount(items);
      if (hasMore && count < 10) {
        void refresh2(true);
      } else {
        revision++;
        display(count);
      }
    };
  }

  // src/panel.css
  var panel_default = ":host {\n  all: initial;\n  position: fixed;\n  z-index: 2147483647;\n  width: min(390px, calc(100vw - 24px));\n  color: var(--fgColor-default, #1f2328);\n  font:\n    14px/1.45 -apple-system,\n    BlinkMacSystemFont,\n    'Segoe UI',\n    sans-serif;\n  --muted: var(--fgColor-muted, #59636e);\n  --line: var(--borderColor-default, #d1d9e0);\n  --hover: var(--bgColor-muted, #f6f8fa);\n  --blue: var(--fgColor-accent, #0969da);\n}\nsection {\n  display: flex;\n  flex-direction: column;\n  max-height: inherit;\n  overflow: hidden;\n  background: var(--bgColor-overlay, var(--bgColor-default, #fff));\n  border: 1px solid var(--line);\n  border-radius: 13px;\n  box-shadow:\n    0 12px 36px #0003,\n    0 2px 6px #0001;\n  animation: show 0.14s ease-out;\n}\n@keyframes show {\n  from {\n    opacity: 0;\n    transform: translateY(-5px);\n  }\n}\n@media (prefers-reduced-motion: reduce) {\n  section {\n    animation: none;\n  }\n}\nheader,\nfooter,\n.meta {\n  display: flex;\n  align-items: center;\n  gap: 8px;\n}\nheader {\n  padding: 11px 14px 11px 16px;\n  border-bottom: 1px solid var(--line);\n  font-weight: 600;\n}\nbutton,\na {\n  font: inherit;\n  color: inherit;\n  cursor: pointer;\n  background: none;\n  border: 0;\n  text-decoration: none;\n}\nbutton {\n  border-radius: 6px;\n  padding: 6px 10px;\n  font-size: 12px;\n  font-weight: 500;\n}\nbutton:hover,\na:hover {\n  background: var(--hover);\n}\n:focus-visible {\n  outline: 2px solid var(--blue);\n  outline-offset: -2px;\n}\n#refresh {\n  margin-left: auto;\n  display: flex;\n  padding: 6px;\n  color: var(--muted);\n}\n#refresh:disabled {\n  opacity: 0.5;\n  cursor: wait;\n}\n#list {\n  overflow: auto;\n  overscroll-behavior: contain;\n}\n.row {\n  display: block;\n  padding: 12px 16px 12px 28px;\n  position: relative;\n  overflow-wrap: anywhere;\n}\n.entry + .entry {\n  border-top: 1px solid var(--borderColor-muted, var(--line));\n}\n.meta {\n  color: var(--muted);\n  font-size: 12px;\n  margin-bottom: 3px;\n}\n.context {\n  white-space: nowrap;\n  text-overflow: ellipsis;\n  overflow: hidden;\n}\ntime {\n  margin-left: auto;\n  white-space: nowrap;\n}\n.unread {\n  font-weight: 600;\n}\n.unread .meta {\n  font-weight: 400;\n}\n.unread::before {\n  content: '';\n  position: absolute;\n  left: 11px;\n  top: 17px;\n  width: 8px;\n  height: 8px;\n  border-radius: 50%;\n  background: var(--bgColor-accent-emphasis, #0969da);\n}\n#status {\n  text-align: center;\n  color: var(--muted);\n  font-size: 13px;\n  padding: 25px 14px;\n}\n#status:empty {\n  display: none;\n}\nfooter {\n  border-top: 1px solid var(--line);\n  justify-content: center;\n  font-size: 13px;\n  color: var(--blue);\n  font-weight: 500;\n}\nfooter a {\n  padding: 12px;\n  text-align: center;\n  flex: 1;\n}\n#more {\n  width: 100%;\n  color: var(--blue);\n  padding: 12px;\n}\n#spinner {\n  width: 11px;\n  height: 11px;\n  border: 2px solid var(--line);\n  border-top-color: var(--blue);\n  border-radius: 50%;\n  animation: spin 0.75s linear infinite;\n}\n@keyframes spin {\n  to {\n    transform: rotate(360deg);\n  }\n}\n@media (prefers-reduced-motion: reduce) {\n  #spinner {\n    animation: none;\n  }\n}\n\n.entry {\n  position: relative;\n}\n.entry:hover,\n.entry:focus-within {\n  background: var(--hover);\n}\n.actions {\n  display: flex;\n  opacity: 0;\n  pointer-events: none;\n  position: absolute;\n  top: 6px;\n  right: 12px;\n  gap: 4px;\n}\n.entry:is(:hover, :focus-within, [aria-busy]) {\n  .actions {\n    opacity: 1;\n    pointer-events: auto;\n  }\n  &:has(.actions) .meta {\n    padding-right: 90px;\n  }\n  &:has(.actions) time {\n    display: none;\n  }\n}\n.actions button {\n  position: relative;\n  display: grid;\n  place-items: center;\n  padding: 5px;\n  color: var(--muted);\n  background: color-mix(in srgb, currentColor 10%, transparent);\n}\n.actions button:hover {\n  color: var(--fgColor-default, #1f2328);\n  background: color-mix(in srgb, currentColor 18%, transparent);\n}\n.action-tip {\n  display: none;\n  position: absolute;\n  top: calc(100% + 4px);\n  left: 50%;\n  transform: translateX(-50%);\n  z-index: 1;\n  padding: 5px 8px;\n  border-radius: 6px;\n  background: var(--bgColor-emphasis, #3d444d);\n  color: var(--fgColor-onEmphasis, #fff);\n  white-space: nowrap;\n  pointer-events: none;\n}\n.action-tip.above {\n  top: auto;\n  bottom: calc(100% + 4px);\n}\n.actions button:last-child .action-tip {\n  left: auto;\n  right: -6px;\n  transform: none;\n}\n.actions button:hover .action-tip,\n#rows:not(:has(.actions button:hover)) button:focus-visible .action-tip {\n  display: block;\n}\n.actions svg {\n  width: 16px;\n  height: 16px;\n  stroke: currentColor;\n  fill: none;\n  stroke-width: 1.5;\n  stroke-linecap: round;\n  stroke-linejoin: round;\n}\n.entry[aria-busy] button {\n  cursor: wait;\n  opacity: 0.5;\n}\n:host(.notification-toast) {\n  bottom: 24px;\n  left: 50%;\n  transform: translateX(-50%);\n  pointer-events: none;\n}\n[role='alert'] {\n  background: var(--bgColor-overlay, var(--bgColor-default, #fff));\n  border: 1px solid var(--borderColor-danger-emphasis, #cf222e);\n  border-radius: 8px;\n  box-shadow: 0 4px 16px #0003;\n  padding: 12px 16px;\n  text-align: center;\n}\n";

  // src/panel.html
  var panel_default2 = '<section aria-label="GitHub notifications" role="region">\n  <header>\n    Notifications\n    <span id="spinner" hidden role="status" aria-label="Checking notifications"></span>\n    <button id="refresh" aria-label="Refresh notifications" title="Refresh">\n      <svg\n        width="16"\n        height="16"\n        viewBox="0 0 16 16"\n        fill="none"\n        stroke="currentColor"\n        stroke-width="1.6"\n        stroke-linecap="round"\n        stroke-linejoin="round"\n      >\n        <path d="M14 2v4h-4M14 6A6 6 0 1 0 14 10" />\n      </svg>\n    </button>\n  </header>\n  <div id="list">\n    <div id="rows"></div>\n    <div id="status" role="status"></div>\n    <button hidden id="more">Load more</button>\n  </div>\n  <footer><a href="/notifications">View all notifications \u2192</a></footer>\n</section>\n';

  // src/panel.ts
  function createPanel() {
    const host2 = document.createElement("div");
    const root2 = host2.attachShadow({ mode: "closed" });
    const style = document.createElement("style");
    style.textContent = panel_default;
    const panel = new DOMParser().parseFromString(panel_default2, "text/html");
    root2.append(style, ...panel.body.children);
    const toast2 = document.createElement("div");
    toast2.className = "notification-toast";
    const message = document.createElement("div");
    message.setAttribute("role", "alert");
    toast2.attachShadow({ mode: "closed" }).append(style.cloneNode(true), message);
    let toastTimer;
    function showError2(text) {
      clearTimeout(toastTimer);
      document.body.append(toast2);
      message.textContent = text;
      toastTimer = setTimeout(() => toast2.remove(), 5e3);
    }
    function get(id) {
      const element = root2.getElementById(id);
      if (!element) throw new Error("Missing panel element " + id);
      return element;
    }
    function button(id) {
      const element = get(id);
      if (!(element instanceof HTMLButtonElement)) throw new Error("Expected a button");
      return element;
    }
    return {
      host: host2,
      root: root2,
      showError: showError2,
      toast: toast2,
      refresh: button("refresh"),
      more: button("more"),
      status: get("status"),
      spinner: get("spinner"),
      rows: get("rows"),
      list: get("list")
    };
  }
  function age(date) {
    const seconds = Math.floor((Date.now() - Date.parse(date)) / 1e3);
    for (const [unit, size] of [
      ["y", 31536e3],
      ["mo", 2592e3],
      ["d", 86400],
      ["h", 3600],
      ["m", 60]
    ]) {
      if (seconds >= size) return Math.floor(seconds / size) + unit;
    }
    return "now";
  }
  var icons = {
    "Mark as done": "M2.5 8.5 6 12l7.5-8",
    Unsubscribe: "M2 2l12 12M5 3.2A4.5 4.5 0 0 1 12.5 6v2M3.5 6v2L2 11h7M6.5 13.5a2 2 0 0 0 3 0",
    Save: "M4 2h8v12l-4-3-4 3z",
    Unsave: "M4 2h8v12l-4-3-4 3z"
  };
  function actionButton(action, onAction) {
    const button = document.createElement("button");
    button.setAttribute("aria-label", action);
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("viewBox", "0 0 16 16");
    svg.setAttribute("aria-hidden", "true");
    const path = document.createElementNS(svg.namespaceURI, "path");
    path.setAttribute("d", icons[action]);
    if (action === "Unsave") path.setAttribute("fill", "currentColor");
    svg.append(path);
    const tip = document.createElement("span");
    tip.className = "action-tip";
    tip.setAttribute("aria-hidden", "true");
    tip.textContent = action;
    button.append(svg, tip);
    function positionTip() {
      const list2 = button.closest("#list");
      if (!list2) return;
      const bounds = list2.getBoundingClientRect();
      const box = button.getBoundingClientRect();
      tip.classList.toggle("above", box.bottom + 4 + tip.offsetHeight > bounds.bottom);
    }
    button.onpointerenter = button.onfocus = positionTip;
    button.onclick = () => onAction(action);
    return button;
  }
  function row(item, onAction) {
    const entry = document.createElement("div");
    entry.className = "entry";
    const link = document.createElement("a");
    link.className = item.unread ? "row unread" : "row";
    link.href = item.href;
    const meta = document.createElement("div");
    meta.className = "meta";
    const context = document.createElement("span");
    context.className = "context";
    context.textContent = item.context;
    meta.append(context);
    if (item.date && Number.isFinite(Date.parse(item.date))) {
      const time = document.createElement("time");
      time.dateTime = item.date;
      time.title = new Date(item.date).toLocaleString();
      time.textContent = age(item.date);
      meta.append(time);
    }
    link.append(meta, item.title);
    if (item.unread) link.setAttribute("aria-label", "Unread, " + item.context + ", " + item.title);
    entry.append(link);
    if (item.actions.size) {
      const actions = document.createElement("div");
      actions.className = "actions";
      for (const action of item.actions.keys()) actions.append(actionButton(action, onAction));
      entry.append(actions);
    }
    return entry;
  }

  // src/tooltip.ts
  var tooltipSelector = 'tool-tip, [role="tooltip"], [class*="prc-Tooltip-Tooltip"]';
  function watchTooltip(button) {
    const linked = button.id ? `tool-tip[for="${CSS.escape(button.id)}"]` : null;
    function mark(tip) {
      if (tip?.matches(tooltipSelector)) tip.setAttribute("data-inbox-hover-tooltip", "");
    }
    function markLabels() {
      for (const name of ["aria-labelledby", "aria-describedby"]) {
        for (const id of button.getAttribute(name)?.split(/\s+/) ?? []) {
          mark(document.getElementById(id));
        }
      }
      const sibling = button.nextElementSibling;
      if (!sibling?.hasAttribute("for")) mark(sibling);
    }
    markLabels();
    if (linked) document.querySelectorAll(linked).forEach(mark);
    const observer = new MutationObserver((records) => {
      if (!button.isConnected) return observer.disconnect();
      for (const record of records) {
        if (record.type === "attributes") markLabels();
        for (const node of record.addedNodes) {
          if (!(node instanceof Element)) continue;
          if (node.matches(tooltipSelector) || node.querySelector(tooltipSelector)) {
            markLabels();
            if (linked && node.matches(linked)) mark(node);
            if (linked) node.querySelectorAll(linked).forEach(mark);
          }
        }
      }
    });
    observer.observe(document.body, { childList: true, subtree: true });
    observer.observe(button, {
      attributes: true,
      attributeFilter: ["aria-labelledby", "aria-describedby"]
    });
    button.addEventListener("pointerleave", () => observer.disconnect(), { once: true });
  }

  // src/content.ts
  var inboxHref = ':is([href="/notifications"], [href^="/notifications?"], [href="https://github.com/notifications"])';
  var selector = [
    "a#global-nav-notifications-button",
    "a#AppHeader-notifications-button",
    "a#notification-indicator",
    'a[data-target~="notification-indicator.link"]',
    `a.AppHeader-button${inboxHref}`,
    // GlobalNav can omit the ID. Match header icons without relying on Primer classes or labels.
    `:is(header, .GlobalNav, .AppHeader, [role="banner"]) a${inboxHref}:has(svg):not([role="menuitem"], [role="menu"] a, [data-component="Breadcrumbs"] a, context-region-crumb a)`
  ].join(",");
  var syncBadge = installBadge(selector);
  function inboxButton(target) {
    return target instanceof Element ? target.closest(selector) : null;
  }
  var { host, root, refresh, more, status, rows, list, spinner, showError, toast } = createPanel();
  var trigger = null;
  var openTimer;
  var closeTimer;
  var next = null;
  var account;
  var generation = 0;
  var loading = false;
  var pendingRefresh = false;
  var loadedPages = 0;
  var removalRevision = 0;
  var rendered = /* @__PURE__ */ new Map();
  rows.addEventListener("click", (event) => {
    if (event.target instanceof Element && event.target.closest("a")) close();
  });
  function reconcile(items, append) {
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
      while (cursor?.hasAttribute("hidden")) cursor = cursor.nextElementSibling;
      if (existing?.element.hidden) continue;
      let element = existing?.element;
      if (!element || !existing || JSON.stringify(existing.item) !== JSON.stringify(item) || [...existing.item.actions.keys()].join() !== [...item.actions.keys()].join()) {
        element = row(item, (action) => void act(id, action));
        const focused = existing?.element.contains(root.activeElement);
        if (existing?.element === cursor) cursor = element;
        existing?.element.replaceWith(element);
        if (focused) element.querySelector("a")?.focus({ preventScroll: true });
      }
      rendered.set(id, { item, element });
      if (element !== cursor) rows.insertBefore(element, cursor);
      cursor = element.nextElementSibling;
    }
  }
  async function act(id, action) {
    checkAccount();
    const entry = rendered.get(id);
    const token = entry?.item.actions.get(action);
    if (!entry || !token || entry.element.hasAttribute("aria-busy")) return;
    const current = generation;
    const { element } = entry;
    const removing = action === "Mark as done" || action === "Unsubscribe";
    element.setAttribute("aria-busy", "true");
    if (removing) {
      const keyboard = root.activeElement?.matches(":focus-visible") && element.contains(root.activeElement);
      element.hidden = true;
      if (keyboard) {
        const links = [...rows.querySelectorAll(".entry:not([hidden]) > a")];
        const following = links.find(
          (link) => element.compareDocumentPosition(link) & Node.DOCUMENT_POSITION_FOLLOWING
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
      await load("refresh");
    } catch {
      if (current !== generation) return;
      if (removing) {
        element.hidden = false;
        updateEmptyState();
      }
      showError(
        action === "Mark as done" ? "Couldn\u2019t mark as done. Notification restored." : action === "Unsubscribe" ? "Couldn\u2019t unsubscribe. Notification restored." : "Couldn\u2019t update this notification. Try again."
      );
    } finally {
      element.removeAttribute("aria-busy");
    }
  }
  function updateEmptyState() {
    status.textContent = rows.querySelector(".entry:not([hidden])") || next ? "" : "You\u2019re all caught up.";
  }
  async function load(mode) {
    if (loading) {
      if (mode === "refresh") pendingRefresh = true;
      return;
    }
    const append = mode === "more";
    const url = append ? next : inboxURL;
    if (!url) return;
    const current = generation;
    const revision = removalRevision;
    loading = true;
    refresh.disabled = more.disabled = true;
    spinner.hidden = false;
    list.setAttribute("aria-busy", "true");
    if (!loadedPages) status.textContent = "Loading notifications\u2026";
    try {
      const page = await fetchInbox(url);
      if (current !== generation) return;
      const items = [...page.items];
      let following = page.next;
      const visited = /* @__PURE__ */ new Set([url]);
      while (!append && following && visited.size < loadedPages && !visited.has(following)) {
        visited.add(following);
        const older = await fetchInbox(following);
        if (current !== generation) return;
        items.push(...older.items);
        following = older.next;
      }
      if (revision !== removalRevision) return;
      reconcile(items, append);
      loadedPages = append ? loadedPages + 1 : visited.size;
      next = following && !visited.has(following) ? following : null;
      if (mode === "refresh") syncBadge(items, Boolean(next));
      updateEmptyState();
    } catch (error) {
      if (current !== generation) return;
      status.textContent = rendered.size ? "Couldn\u2019t refresh. Showing saved notifications." : error instanceof InboxError ? error.message : "Couldn\u2019t load notifications. Try refreshing.";
    } finally {
      if (current === generation) {
        loading = false;
        refresh.disabled = more.disabled = false;
        more.hidden = !next;
        spinner.hidden = true;
        list.setAttribute("aria-busy", "false");
        if (pendingRefresh) {
          pendingRefresh = false;
          void load("refresh");
        }
      }
    }
  }
  refresh.onclick = () => load("refresh");
  more.onclick = () => load("more");
  function checkAccount() {
    const login = document.querySelector('meta[name="user-login"]')?.content;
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
    if (!loadedPages && !loading && document.querySelector(selector)) void load("prefetch");
  }
  prefetch();
  document.addEventListener("turbo:load", prefetch);
  function position() {
    if (!trigger) return;
    const box = trigger.getBoundingClientRect();
    if (!trigger.isConnected || box.bottom <= 0 || box.top >= innerHeight) return close();
    host.style.right = Math.max(12, Math.min(innerWidth - box.right, innerWidth - host.offsetWidth - 12)) + "px";
    host.style.top = box.bottom + 8 + "px";
    host.style.maxHeight = Math.min(510, innerHeight - box.bottom - 24) + "px";
  }
  function open(button) {
    clearTimeout(openTimer);
    if (!button.isConnected) return;
    clearTimeout(closeTimer);
    trigger = button;
    checkAccount();
    if (host.isConnected) return;
    document.body.append(host);
    position();
    void load("refresh");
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
      if (!host.matches(":hover") && !root.activeElement?.matches(":focus-visible") && !trigger?.matches(":hover"))
        close();
    }, 200);
  }
  document.addEventListener("pointerover", (event) => {
    const button = inboxButton(event.target);
    if (!button || event.pointerType === "touch" || event.relatedTarget instanceof Node && button.contains(event.relatedTarget))
      return;
    watchTooltip(button);
    clearTimeout(closeTimer);
    clearTimeout(openTimer);
    openTimer = setTimeout(() => open(button), 135);
  });
  document.addEventListener("pointerout", (event) => {
    const button = inboxButton(event.target);
    if (button && !(event.relatedTarget instanceof Node && button.contains(event.relatedTarget)))
      leave();
  });
  host.onpointerenter = () => clearTimeout(closeTimer);
  host.onpointerleave = leave;
  host.addEventListener("focusout", leave);
  document.addEventListener(
    "pointerdown",
    (event) => {
      if (event.target !== host) close();
    },
    true
  );
  document.addEventListener("keydown", (event) => {
    const button = inboxButton(event.target);
    if (button && event.key === "ArrowDown") {
      event.preventDefault();
      open(button);
      root.querySelector(".entry:not([hidden]) .row, footer a")?.focus();
    } else if (trigger && event.key === "Escape") {
      if (root.activeElement) trigger.focus();
      close();
    }
  });
  window.addEventListener("resize", () => trigger && position());
  window.addEventListener("scroll", () => trigger && position(), true);
  document.addEventListener("turbo:before-render", close);
  window.addEventListener("pagehide", close);
})();
