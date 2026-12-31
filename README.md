# Out Book

A personal bookmark dashboard with tabs, groups, search, JSON backups and periodic reachability checks. The frontend uses plain HTML, CSS and JavaScript. Four Node.js functions run on Netlify or Vercel. No database or npm dependencies are required.

## Before switching from the old version

Open the original dashboard in the browser and at the address where you saved your bookmarks. Choose **Settings → Export backup** before replacing the old files. The app migrates browser preferences, visit counts and check history automatically. Legacy browser-only bookmarks still require JSON import. After deployment, sign in and use **Settings → Restore a trusted backup**. A restore replaces the entire collection, including settings. Export each browser separately if their collections differ.

## Deploy from GitHub

### 1. Create two repositories

| Repository | Contents | Connect to hosting provider |
| --- | --- | --- |
| bookmark-dashboard | All application files from this folder including api/ and lib/ | Yes |
| bookmark-dashboard-data | Private storage for data/bookmarks.json | No |

Create the data repository as **private** and select **Add a README** so it has an initial commit and default branch. Leave the JSON file absent. Out Book creates it on the first save. The default branch must accept direct commits from the token owner. The API refuses public data repositories.

Push this folder to the application repository with index.html at its root. For an empty application repository, run the following in this folder after replacing YOUR_USERNAME.

```sh
git init
git add .
git status
git commit -m "Add Out Book dashboard"
git branch -M main
git remote add origin https://github.com/YOUR_USERNAME/bookmark-dashboard.git
git push -u origin main
```

Review staged files before committing. Keep credentials and personal exports outside the application repository.

### 2. Create a GitHub token

Open [GitHub fine-grained tokens](https://github.com/settings/personal-access-tokens/new). Choose the data repository owner, **Only select repositories** and just the private data repository. Set **Repository permissions → Contents → Read and write**. Keep the required metadata permission. Generate the token and save it securely. If the owner is an organization, check whether approval is required.

Set a renewal reminder before token expiration. Expiration stops synchronization but leaves the file and its history in GitHub.

### 3. Choose Netlify or Vercel

#### Netlify

1. Connect the application repository to your Netlify project. For an existing site, verify the production branch includes netlify.toml, netlify/functions/, scripts/, lib/ and api/. Use the repository root as the base directory.
2. The committed netlify.toml runs **node scripts/build-netlify.mjs**, publishes **dist**, and bundles **netlify/functions**. The generated dist directory only contains the frontend. Uploading dist alone will leave the API unavailable.
3. In **Project configuration > Environment variables**, enter the five variables listed below. Include the production context and Functions scope (or all scopes). Reuse your private data repository to retain existing bookmarks.
4. Trigger a new production deploy. Confirm the deploy lists auth, bookmarks, health and sync as functions. The wrappers map directly to /api/auth, /api/bookmarks, /api/health and /api/sync using custom paths. No redirects are required.
5. If login still returns 404, check the deployed commit, base directory and function list. In the browser Network panel, a signed-out dashboard should receive HTTP 401 from GET /api/bookmarks. A 503 from POST /api/auth indicates missing or invalid environment configuration. A 200 on login should set a session cookie.

Netlify and Vercel share the same handlers. Each domain has its own session. Use the same private repository for shared data. See [Netlify function routing](https://docs.netlify.com/build/functions/get-started/) and [function environment variables](https://docs.netlify.com/build/functions/environment-variables/).

#### Vercel

Open [New Project](https://vercel.com/new), import the application repository and choose **Other** for the framework. Use the repository root. Leave the build and install commands unset and keep the default output directory. Vercel serves the static files and runs the handlers under api/.

#### Environment variables for either platform

Add these environment variables to **Production** before deploying. Use a separate data repository and credentials for previews if needed. Keep production secrets away from untrusted preview code.

| Variable | Value |
| --- | --- |
| GITHUB_OWNER | GitHub username or organization owning the data repository |
| GITHUB_DATA_REPO | bookmark-dashboard-data without owner or .git |
| GITHUB_TOKEN | Fine-grained token from step 2 |
| DASHBOARD_PASSWORD | Unique long random password from a password manager |
| SESSION_SECRET | Independent random secret of at least 32 characters |

Generate a session secret locally with Node.js.

```sh
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
```

Click **Deploy**. Redeploy after changing environment variables. Never put secrets in app.js or index.html. The included .env.example lists variable names only.

### 4. Verify the installation

1. Open the HTTPS deployment and sign in. A new collection starts with Workspace → General.
2. Add a website and wait for **Saved to GitHub**.
3. Check that data/bookmarks.json exists in the private repository. It contains tabs, groups, websites and the check interval in one revision.
4. Sign in from another browser and verify the bookmark appears. Edit it and return focus to the first window to refresh.
5. Sign out and reload to verify the sign-in screen appears.

## Private GitHub storage and migration

No new environment variables or token scopes are required. Limit the fine-grained GitHub token to the private data repository with Contents read/write and the required metadata access. Keep the token on the server. The application uses the [repository Contents API](https://docs.github.com/en/rest/repos/contents) and reads larger files with the [Git blobs API](https://docs.github.com/en/rest/git/blobs).

| Repository file | Contents |
| --- | --- |
| data/bookmarks.json | Tabs, groups, order, links, tags, notes, favorites, tasks, recycle bin and check interval |
| data/preferences.json | Selected theme, accent, list/grid view and resized JPEG wallpaper |
| data/visits.json | Hashed URL identifiers, counts per browser and last-opened timestamps |
| data/checks.json.gz | Compressed rolling 15-day check history, including response codes and timings |

After deploying, sign in on the original browser and domain first. Let the status beside the theme picker reach **Synced** before closing the page or clearing site data. Repeat on each browser containing prior activity. Browser-only data cannot be retrieved from another device until the original device uploads it. A different origin, including another hosting domain, has separate browser storage. If settings already exist online, they take priority over local defaults. Select a theme or re-upload the wallpaper to change the shared choice.

Changes to appearance are sent after selection. Visit counters merge by browser. Check rows upload in batches after checks finish, with a local checkpoint for retries. **Retry sync** retries pending data. A temporary connection failure can leave changes on just the originating browser. Verify **Synced** and the separate bookmark save status before clearing browser data. Sessions, UI interactions such as open dialogs and search filters, and local retry markers stay device-specific.

The active history excludes checks older than 15 days. GitHub keeps old revisions, including past wallpapers and deleted history. The check file is trimmed when synced. Frequent checks and visits create commits and increase repository storage and API usage. Sync files are limited to 4 MB each, with a 3.5 MB encoded wallpaper limit. Keep an independent backup of the entire private data repository. The in-app JSON export contains only the bookmark collection, not the three other files.

## Behavior and recovery

- All signed-in browsers share one collection. Reads happen on login, page load and window focus when no editor or unsaved change is active. Each save uses the GitHub file SHA to guard against conflicting edits.
- If saving fails, keep the tab open and choose **Export edits** before reloading. Reload the current version and reapply the missing changes. Import only if you intend to replace everything. The collection size limit is 950,000 bytes including formatting.
- If an edit was deleted, download the earlier JSON from the private repository's file history and restore it through Settings. Keep occasional independent offline exports. Git history retains deleted URLs, so avoid saving links containing credentials or access tokens.
- For sync errors, verify repository privacy, spelling, token expiration, Contents permission, default branch rules and the deployed environment variables. A changed password or session secret invalidates previous sessions.
- Sessions use a signed, secure, HTTP-only cookie valid for 12 hours. This is a single shared password application. Configure rate limiting for POST /api/auth on your hosting platform before exposing it widely. Sign out on shared devices.
## Out Book 2.0

| Control | What it does |
| --- | --- |
| Quick find or Ctrl/Cmd + K | Search all tabs, URLs, tags, descriptions, notes and commands. Navigate with the arrow keys, Enter and Escape. |
| Add website | Enter a URL to look up the title and description. The checker fetches the page after you stop typing. Review the suggestions, add comma-separated tags and confirm any duplicate. |
| Recent and Most visited | Show up to 50 sites opened from Out Book across synced devices. |
| Right-click or the three-dot menu | Open, edit, move, copy, check history, duplicate or recycle a website. |
| Notes & tasks | Add personal notes and checklist items. Use Save notes & tasks to sync them to GitHub. Closing without saving discards changes. |
| Recycle bin | Recover deleted tabs, groups or sites for 30 days. Restore uses the original parent names when available, otherwise the current tab or first group. Expired entries disappear on load or while open and are removed from the JSON on the next save. Git history may retain earlier copies. |
| Theme picker | Choose a preset, adjust the accent color and upload a local wallpaper. The browser resizes the image before syncing it to the private repository. |
| Settings | Export browser bookmarks to HTML or import a trusted browser HTML export into a new tab. Nested folders become group paths. Duplicates and unsupported URLs are skipped. Use JSON for a collection backup including tags, tasks and notes. |

Drag the dotted handles on tabs and group names to reorder them, or focus the heading and press Alt with an arrow key. A confirmation appears after saving. The GitHub collection limit includes the recycle bin, notes and tasks.

Open a card's status row for a 15-day chart. Each bar shows the share of successful checks, with gray for missing data. Response times measure the server-side check, including lookup, redirects and reading the page sample. These are observations while Out Book was running. A closed dashboard produces no measurements.

### Install the app

Deploy the complete repository over HTTPS. Use **Install app** when your browser offers it, or its install or Add to Home Screen menu. Icons, the manifest and the service worker ship with the Netlify build. The service worker caches only public interface files. Sign-in, bookmarks, editing and monitoring require connectivity. Device preferences and local histories persist after signing out.

## Organize bookmarks

Use **New tab** to create a workspace with an empty General group. Use **New group** to add another section. Select a group heading to collapse or reopen it. Star a bookmark to mark it as a favorite across devices. The toolbar star filters the current tab, and the list button switches between tiles and compact rows across devices.

Drag the six-dot handle onto another tile to take its position, or drop into another group in the same tab. Use the arrow keys on a focused handle to reorder within a group. Changes sync to GitHub.

The checker looks for favicon links in the page header. The card falls back to /favicon.ico and then the bookmark initial.

## Bookmark notes

Use **Add website** or the **•••** menu on a bookmark to add or edit multiline notes. Clear the field and save to remove them. Expand **Notes** on the card to read them. Only one note opens at a time. Searching expands the first matching note.

Notes sync with bookmarks and appear in JSON backups and Git history. Avoid storing passwords or tokens here.

## Monitoring and appearance

The animated globe shows the active tab. Each orbital marker represents a website and follows its latest status color. Select a count to filter the cards. The percentage describes the most recent checks, not historical uptime. Drag the globe horizontally to spin it. The globe respects reduced-motion preferences.

- Use the theme preview picker above the banner to switch between Dawn, Mint and Iris (light) or Midnight, Pine and Plum (dark). The selected preset syncs across devices.
- Checks run on addition and at the configured interval while the page is open. Background tabs may throttle timers. Each open dashboard makes one function request per site per cycle.
- Select the status row on a card to view its last 15 days of checks. IndexedDB stores timestamps, response codes, labels and hashed URL identifiers locally. Expired entries are removed at startup and every minute while running. When closed, cleanup resumes at next launch. This history stays on the device across sign-outs. Clearing browser site data removes it. The private repository keeps a synchronized copy.
- The server sends GET requests to public IPv4 destinations on standard HTTP and HTTPS ports and follows up to four validated redirects. Use links that are safe to request repeatedly. Favicons load directly from bookmarked sites in the browser.

| Status | Meaning |
| --- | --- |
| Reachable | HTTP 2xx without a detected maintenance message |
| Maintenance | A common English maintenance notice was detected within the first 32 KiB of HTML or plain text. Dynamic pages or unusual wording may be missed. |
| Restricted | HTTP 401, 403 or 429 |
| Error | Other HTTP 4xx or 5xx responses, including a 501 returned for GET |
| Unverified | The check could not confirm a result, for example due to timeouts, disallowed destinations or excessive redirects |

## Local development and tests

Use a current Node.js release such as Node 24. Copy .env.example to .env.local and supply development values. Run `npx netlify-cli dev` for Netlify or `npx vercel dev` from the project root and open the localhost URL it prints. Opening index.html directly cannot run the API.

Run `node --test test/api.test.js test/netlify.test.mjs test/sync.test.mjs` for offline API tests with simulated GitHub responses. No real credentials are needed.

See the [GitHub Contents API](https://docs.github.com/en/rest/repos/contents), [Vercel Node.js runtime](https://vercel.com/docs/functions/runtimes/node-js) and [Vercel environment variables](https://vercel.com/docs/environment-variables).
