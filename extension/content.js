"use strict";
(() => {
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
  var panel_default = ":host {\n  all: initial;\n  position: fixed;\n  z-index: 2147483647;\n  width: min(390px, calc(100vw - 24px));\n  color: var(--fgColor-default, #1f2328);\n  font:\n    14px/1.45 -apple-system,\n    BlinkMacSystemFont,\n    'Segoe UI',\n    sans-serif;\n  --muted: var(--fgColor-muted, #59636e);\n  --line: var(--borderColor-default, #d1d9e0);\n  --hover: var(--bgColor-muted, #f6f8fa);\n  --blue: var(--fgColor-accent, #0969da);\n}\nsection {\n  display: flex;\n  flex-direction: column;\n  max-height: inherit;\n  overflow: hidden;\n  background: var(--bgColor-overlay, var(--bgColor-default, #fff));\n  border: 1px solid var(--line);\n  border-radius: 13px;\n  box-shadow:\n    0 12px 36px #0003,\n    0 2px 6px #0001;\n  animation: show 0.14s ease-out;\n}\n@keyframes show {\n  from {\n    opacity: 0;\n    transform: translateY(-5px);\n  }\n}\n@media (prefers-reduced-motion: reduce) {\n  section {\n    animation: none;\n  }\n}\nheader,\nfooter,\n.meta {\n  display: flex;\n  align-items: center;\n  gap: 8px;\n}\nheader {\n  padding: 11px 14px 11px 16px;\n  border-bottom: 1px solid var(--line);\n  font-weight: 600;\n}\nbutton,\na {\n  font: inherit;\n  color: inherit;\n  cursor: pointer;\n  background: none;\n  border: 0;\n  text-decoration: none;\n}\nbutton {\n  border-radius: 6px;\n  padding: 6px 10px;\n  font-size: 12px;\n  font-weight: 500;\n}\nbutton:hover,\na:hover {\n  background: var(--hover);\n}\n:focus-visible {\n  outline: 2px solid var(--blue);\n  outline-offset: -2px;\n}\n#refresh {\n  margin-left: auto;\n  display: flex;\n  padding: 6px;\n  color: var(--muted);\n}\n#refresh:disabled {\n  opacity: 0.5;\n  cursor: wait;\n}\n#list {\n  overflow: auto;\n  overscroll-behavior: contain;\n}\n.row {\n  display: block;\n  padding: 12px 16px 12px 28px;\n  position: relative;\n  overflow-wrap: anywhere;\n}\n.row + .row {\n  border-top: 1px solid var(--borderColor-muted, var(--line));\n}\n.meta {\n  color: var(--muted);\n  font-size: 12px;\n  margin-bottom: 3px;\n}\n.context {\n  white-space: nowrap;\n  text-overflow: ellipsis;\n  overflow: hidden;\n}\ntime {\n  margin-left: auto;\n  white-space: nowrap;\n}\n.unread {\n  font-weight: 600;\n}\n.unread .meta {\n  font-weight: 400;\n}\n.unread::before {\n  content: '';\n  position: absolute;\n  left: 11px;\n  top: 17px;\n  width: 8px;\n  height: 8px;\n  border-radius: 50%;\n  background: var(--bgColor-accent-emphasis, #0969da);\n}\n#status {\n  text-align: center;\n  color: var(--muted);\n  font-size: 13px;\n  padding: 25px 14px;\n}\n#status:empty {\n  display: none;\n}\nfooter {\n  border-top: 1px solid var(--line);\n  justify-content: center;\n  font-size: 13px;\n  color: var(--blue);\n  font-weight: 500;\n}\nfooter a {\n  padding: 12px;\n  text-align: center;\n  flex: 1;\n}\n#more {\n  width: 100%;\n  color: var(--blue);\n  padding: 12px;\n}\n#spinner {\n  width: 11px;\n  height: 11px;\n  border: 2px solid var(--line);\n  border-top-color: var(--blue);\n  border-radius: 50%;\n  animation: spin 0.75s linear infinite;\n}\n@keyframes spin {\n  to {\n    transform: rotate(360deg);\n  }\n}\n@media (prefers-reduced-motion: reduce) {\n  #spinner {\n    animation: none;\n  }\n}\n";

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
  function row(item) {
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
    return link;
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
  var selector = [
    "a#notification-indicator",
    'a.AppHeader-button[href="/notifications"]',
    ...["header", ".AppHeader", ".GlobalNav", '[role="banner"]'].flatMap(
      (scope) => [
        'a[href="/notifications"]',
        'a[href^="/notifications?"]',
        'a[href="https://github.com/notifications"]'
      ].map((link) => scope + " " + link)
    )
  ].join(",");
  var syncBadge = installBadge(selector);
  function inboxButton(target) {
    return target instanceof Element ? target.closest(selector) : null;
  }
  var { host, root, refresh, more, status, rows, list, spinner } = createPanel();
  var trigger = null;
  var openTimer;
  var closeTimer;
  var next = null;
  var account;
  var generation = 0;
  var loading = false;
  var pendingRefresh = false;
  var loadedPages = 0;
  var rendered = /* @__PURE__ */ new Map();
  rows.addEventListener("click", (event) => {
    if (event.target instanceof Element && event.target.closest("a")) close();
  });
  function reconcile(items, append) {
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
  async function load(mode) {
    if (loading) {
      if (mode === "refresh") pendingRefresh = true;
      return;
    }
    const append = mode === "more";
    const url = append ? next : inboxURL;
    if (!url) return;
    const current = generation;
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
      reconcile(items, append);
      loadedPages = append ? loadedPages + 1 : visited.size;
      next = following && !visited.has(following) ? following : null;
      if (mode === "refresh") syncBadge(items, Boolean(next));
      status.textContent = rendered.size ? "" : "You\u2019re all caught up.";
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
      root.querySelector(".row, footer a")?.focus();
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
