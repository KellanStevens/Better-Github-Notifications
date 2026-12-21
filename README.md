<h1 align="center">Better GitHub Notifications</h1>

<p align="center">Hover over GitHub’s inbox icon to check notifications without leaving the page.</p>

<p align="center">
  <a href="https://github.com/KellanStevens/Better-Github-Notifications/releases/latest/download/better-github-notifications.zip"><strong>Download the extension</strong></a>
  · <a href="#installation">Installation</a>
  · <a href="https://github.com/KellanStevens/Better-Github-Notifications/releases">Release notes</a>
</p>

<p align="center">
  <img src="docs/inbox-preview.png" width="458" alt="GitHub inbox preview showing four sample threads, two unread, with repository names and timestamps">
</p>

The inbox badge shows your unread count up to **9+** and disappears when you’re caught up. Open the preview to scan recent threads, see which ones are unread, and jump straight to a conversation. Clicking the inbox icon still opens GitHub’s full inbox.

## Installation

[Download the latest ZIP](https://github.com/KellanStevens/Better-Github-Notifications/releases/latest/download/better-github-notifications.zip). The same package works in Chrome and Safari on Mac. It includes the compiled extension, so you can skip the build steps.

### Chrome

1. Extract the ZIP into a folder you’ll keep on your computer.
2. Open `chrome://extensions` and enable **Developer mode**.
3. Click **Load unpacked** and select the folder containing `manifest.json`.
4. Refresh any open GitHub tabs and hover over the inbox icon.

### Firefox desktop

1. Download and extract the [repository ZIP](https://github.com/KellanStevens/Better-Github-Notifications/archive/refs/heads/main.zip).
2. Open `about:debugging#/runtime/this-firefox` and select **Load Temporary Add-on**.
3. Choose `extension/manifest.json` inside the extracted folder. If you built the Firefox ZIP locally, you can select that ZIP directly.
4. Refresh GitHub and hover over the inbox icon.

Firefox removes temporary add-ons when you restart the browser. A permanent installation requires a Mozilla-signed build.

### Safari on macOS

1. In **Safari → Settings → Advanced**, enable **Show features for web developers**.
2. Open **Settings → Developer** and click **Add Temporary Extension**.
3. Select the ZIP or its extracted folder. Approve the prompt and allow access to `github.com`.
4. Refresh GitHub and hover over the inbox icon.

Safari removes temporary extensions when you quit Safari or after 24 hours, whichever comes first. See [Apple’s Safari extension guide](https://developer.apple.com/documentation/safariservices/running-your-safari-web-extension) for details.

## Using the preview

- **Check for updates.** The panel shows prefetched threads while a small spinner indicates a refresh. Unchanged rows stay in place. Use the refresh button to check again.
- **Manage a thread.** Hover over a notification or focus its link with the keyboard to reveal **Mark as done**, **Unsubscribe**, and **Save** or **Unsave**. Marking a thread as done or unsubscribing hides it immediately. If the update fails, the thread returns and a message explains what happened.
- **Browse older threads.** Scroll to **Load more** or select **View all notifications** to open the full inbox.
- **Use the keyboard.** Focus the inbox icon and press <kbd>↓</kbd> to open the panel. Navigate with <kbd>Tab</kbd> and <kbd>Shift</kbd> + <kbd>Tab</kbd>. Press <kbd>Esc</kbd> to close it.

## Privacy and permissions

The extension runs only on `github.com` and uses your signed-in session. It reads GitHub’s inbox pages directly, keeps results in the tab’s memory, and sends no data to third parties. You don’t need a personal access token.

Previewing a thread leaves its read status unchanged. Opening a thread follows GitHub’s usual behavior.

The extension relies on GitHub’s page structure. If a GitHub update breaks the preview, you can still click the inbox icon to open your notifications. [Report an issue](https://github.com/KellanStevens/Better-Github-Notifications/issues/new) with your browser version and steps to reproduce it. Please remove private repository names and notification content from screenshots.

## Development

Use [mise](https://mise.jdx.dev/) from the repository root for the pinned Node.js version. Tasks install locked npm dependencies as needed. Run `mise tasks` to see the available commands.

```sh
mise trust
mise run preview
```

The playground opens an isolated Chromium window with simulated GitHub responses. Hover over **Inbox** or focus it and press ↓. Saving TypeScript, HTML or CSS imported by the content script rebuilds the bundle and reloads the page. The playground runs the bundle as a page script for live reload. It needs no GitHub account and doesn't exercise extension permissions.

To work in your own browser, run `mise run dev` and load the [extension](extension/) folder unpacked. After a rebuild, reload the extension and refresh GitHub. Both watch commands skip type checking for speed. Use `mise run typecheck` for a separate check.

### Before opening a pull request

Run `mise run check` for the same checks as the CI Build job. It checks formatting, runs Oxlint and parser tests, regenerates icons, typechecks, bundles, verifies matching package and manifest versions, and tests both ZIPs with `unzip`. It fails if tracked files in `extension/` differ from the Git index. Review and stage any intended generated changes, including `extension/content.js`, then rerun the check. This keeps a fresh checkout ready to load.

Run the browser suites separately for changes to extension behavior. The Chromium tasks install Playwright’s full Chromium browser unless you set `CHROMIUM` to an executable path. The Firefox suite requires desktop Firefox and accepts a `FIREFOX` path override.

| Command | What it does |
| --- | --- |
| `mise run build` | Checks TypeScript and bundles the content script once |
| `mise run test-unit` | Runs inbox parser tests without a browser or build |
| `mise run test` | Tests the unpacked extension in Chromium with simulated GitHub responses |
| `mise run test-firefox` | Tests the packaged add-on in a fresh Firefox profile |
| `mise run lint` | Checks source, tests and scripts with Oxlint |
| `mise run format-check` | Checks formatting without changing files |
| `mise run format` | Formats the source, tests and scripts |
| `mise run package` | Creates the Chrome/Safari ZIP and a separate Firefox ZIP in `dist/` |
| `mise run icons` | Generates PNG icons from the [source SVG](src/icon.svg) |
