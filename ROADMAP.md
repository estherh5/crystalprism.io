# Roadmap

Committed doc, not scratch. Kept current by hand as work ships.
**Shipped** = live in production. **Next** = intended, not promised.
**Declined** = decided against, with the reason, so it doesn't get re-proposed.
**Open questions** = unresolved calls, with what would settle them.

## Shipped

- **2026-12** **A failed Sign out stays on the page (2026-12-29).** When the server doesn't confirm it
  (offline, an error, or a 4s stall), the menu stays open with "Couldn’t sign out. Check your connection and
  try again." and Sign out ready to press, instead of leaving for Sign In to be told there. Same in hn-stats.
- **2026-12** **Vantage's demo server cleans up after itself (2026-12-25).** `tools/tours/vantage-server.sh` restores,
  seeds, builds and serves the recording copy, and links the photo backup into `vantage/web/public/demo` only while
  it runs. The link was a README step nobody undid from 2026-08-03: each restart of Vantage's Mac copy read the whole
  backup on the external drive first, and `/demo/` handed the photos out without sign-in on the tailnet. The seed
  also reads each photo's folder from its row now: it had been dropping the 1,600 River photos in the newer layout.
- **2026-12** **Saved drawings open in the easel again (2026-12-24).** The R2 image bucket sends no
  CORS headers, so the easel's canvas was refused every stored drawing and stayed blank with no
  message. `canvashare.crystalprism.io/drawings/*` now proxies the bucket same-origin
  (`_redirects`, from `build-redirects.mjs`), and the easel waits for the image itself instead of a
  500 ms timer, so a failed one shows "Couldn't load this drawing." with Retry.
  `tests/easel-drawing.test.js` drives the real page through both.
- **2026-12** **Every page names its canonical URL (2026-12-24).** Search Console listed 21 pages as
  "Duplicate without user-selected canonical": `/index.html`, `?drawing=` and `?next=` variants had
  nothing saying which URL was the real one. Fixed pages carry a static `<link rel="canonical">`;
  posts and profiles, whose query string is the content, set it from `common.js#setCanonical` once
  loaded. The sitemap dropped the post and profile pages with no post or user named, and
  `/my-account/`, which redirects signed-out visitors. `tests/canonical.test.js` holds all of it.
- **2026-10** **Whole-app critique + audit: every route keyboard-usable, every load visible, no native dialogs.** The homepage's splash facets, 27 project tiles (names now always shown) and project modal (a real dialog: focus moves in, is trapped, returns to the tile) work from the keyboard, and closed modals and inactive pages are `inert`. Every fetch-on-mount paints "Loading…" in its own slot and ends in content or a failure with Retry (`common.js` `slotLoading`/`slotFailure`/`fetchWithTimeout`); every network-bound control shows a busy label on itself (`setBusy`). All ~68 `alert`/`confirm` calls became inline errors and in-page confirms, and signed-out visitors get "Sign in to comment/post" prompts. Vicarious no longer locks under a stray backdrop, Rhythm of Life's per-load TypeErrors are gone, text contrast passes across all apps, tap targets are 44px on phones, `lang` + `<main>` on every page, no horizontal scroll, `browserstack.svg` 950KB → 6KB. — impeccable 27/40, 2026-10-28
- **2026-10** **Sign out stays in the open menu until it lands.** The vanilla fleet kit (`fleet-menu.js` + `fleet.css`, recopied byte-identical to marian and hn-stats) gained the React kit's busy state: a row with a `busyLabel` keeps the panel open reading "Signing out…" beside a spinner, `aria-disabled`, and outside presses and scroll no longer close it mid-sign-out; a rejected action shows its `failLabel` as a `role="alert"` line. Before, the panel closed first, so the "Signing out…" row `common.js` swapped in was never seen.
- **2026-10** **The fleet apps + account menu and footer on the homepage and all six legacy apps.**
  The homepage, Timespace, Shapes In Rain, Rhythm of Life, CanvaShare, Thought Writer and
  Vicarious (and the account pages) now carry the fleet kit: the old top-left diamond dropdown
  table and the Create Account / Sign In / Sign Out text links are gone, the diamond stays as the
  leading home mark, and a trailing trigger opens the shared panel (username, Settings, Sign out
  or Sign in, then the apps grid; a bottom sheet on phones). `fleet-menu.js` is a vanilla port of
  the React kit with a byte-identical `fleet.css`; `common.js` reads `/apps.json` with
  `FLEET_FALLBACK` for an outage and waits on `verifySession()` before showing an account
  (`#header[data-session]`). The footer is the kit's, in flow. `/apps.json` answers with
  `Access-Control-Allow-Origin: *` so the fleet apps can read it, and the hidden apps (almanac,
  hearsay, ration) have their icons. `tests/fleet-menu.test.js`, `tests/common-apps-json.test.js`.
- **2026-10** **Static links to the legacy apps stay local in dev.** Off crystalprism.io,
  `common.js#localizeAppLinks` rewrites every static `<a>` to a legacy-app subdomain or the apex
  through `appUrl`/`homeUrl` at load, so a localhost session no longer leaves for prod on click.
  Links to fleet apps and auth.crystalprism.io stay absolute — they aren't served locally.
- **2026-10** **Each app subdomain has its own Plausible site.** Pages under an app directory send
  `data-domain="<host>.crystalprism.io"` (`user/` sends `account.crystalprism.io`), so the
  `crystalprism.io` site's `/` is the homepage alone. The seven sites were added on the Plausible
  instance; history before this stays in the `crystalprism.io` site. `tests/analytics-domain.test.js`
  pins every page's `data-domain` to the host that serves it.

- **2026-10** **Sign-out is a POST from the menu, so no link can sign a visitor out.** The menu's
  Sign Out (`common.js#signOut`) calls `POST /api/logout` itself, shows "Signing Out…" while it
  runs (abandoned after 4s), then lands on `sign-in/?signed-out`. That param only picks a banner,
  and the session check decides which one: signed out, or "still signed in". The old
  `sign-in/?request=logout` GET (logout CSRF) does nothing now. `tests/logout.test.js` drives the
  real click and pins that neither URL calls `/logout`.

- **2026-10** **The six legacy apps and the account pages live on their own subdomains.** Timespace,
  Vicarious, CanvaShare, Thought Writer, Shapes in Rain and Rhythm of Life serve at
  `<app>.crystalprism.io`, and `user/` at `account.crystalprism.io`, all from this one Netlify site
  via host rules in `_redirects` (generated by `tools/subdomains/build-redirects.mjs`, pinned by
  `tests/subdomain-routing.test.js`). Old `crystalprism.io/<app>/…` URLs 301 with path and query kept.
  Cross-app links go through `common.js#appUrl`/`homeUrl`; sign-in takes a validated `?next=`
  (`safeNext`) across the Google round trip; the editor opens a post by `?post=`. Pages whose UI
  depends on who is signed in wait for `verifySession`, since storage is now per subdomain.
  API and auth CORS allowlists and every fleet link to the old paths were updated alongside.

- **2026-09** [security] **API counts and scores can no longer render as markup.** Like and view
  counts, profile stats, high scores, leaderboard scores and comment counts went into `innerHTML`
  raw, so a string in an API row would have been parsed as HTML. They now go in through
  `textContent`, coerced with `Number(x) || 0`, in `canvashare/main.js#displayDrawings`,
  `user/main.js`, `user/my-account/main.js`, `shapes-in-rain/main.js`, `thought-writer/main.js`
  and `thought-writer/post/main.js`; valid numbers render exactly as before. Rhythm of Life's
  leaderboard already used text nodes.
- **2026-09** **Profiles load from cache when the API is down.** `user/main.js#loadPersonalInfo`
  wrote `username + 'profile'` but read `username + '-profile'`, so the offline fallback never
  hit; it now writes `-profile`, matching the drawings/posts/comments caches.
  `tests/profile-cache.test.js` loads a profile online, then offline, and checks it still shows.
  The offline path also no longer throws `Cannot read properties of undefined (reading 'ok')`:
  its `.then` now skips the response the `.catch` already handled, like the other loaders.
- **2026-09** **Create-account no longer hangs after the account exists.** When the sign-in that
  follows `POST /user` fails with any status but 200/429, or with a network error,
  `user/create-account/main.js#createAccount` says the account was created and sends the visitor
  to Sign In, instead of leaving the Create button disabled; `tests/create-account.test.js` covers
  200, 429, 500, 401 and abort. The paired claim that `user/my-account/main.js#checkPassword`'s 429
  branch leaves the verify modal open was false: the modal's Submit carries `data-dismiss="modal"`,
  so real Bootstrap closes it before `/login` answers (probed in headless Chromium; a 401 reopens it).
- **2026-09** **The stored username is URL-encoded in every API path.** All nine requests in
  `user/my-account/main.js` (including the drawings and comments lists) and
  `thought-writer/editor/main.js#loadPosts` wrap it in `encodeURIComponent`, matching the profile
  links; `tests/security.test.js` fails if a raw one comes back.
- **2026-09** **My Account and the Thought Writer editor wait for the one-time token migration.**
  Both pages chain their data requests on `checkIfLoggedIn()`'s Promise, so a visitor still holding a
  pre-cookie token gets their data on the first load instead of a blank page. My Account no longer
  bounces a migrating visitor with no stored username through Sign In and back, and
  `common.js#verifySession` resolves only after it has stored the username. Covered by
  `tests/migration.test.js`.

- **2026-09** **Sign-out only reports success when the server confirms it.**
  `common.js#requestLogout` clears `username` only on a 2xx from `/api/logout`; on a network or
  server error the sign-in page keeps the header signed in, skips the redirect to My Account, and
  says "Sign-out didn't reach the server, so you're still signed in." Clicking Sign Out again
  retries. The session check now waits for the logout to settle. Covered by
  `tests/logout.test.js` (red on the old code).
- **2026-09** **Security roadmap closed — session cookie, CSP, username URLs, markup check.**
  - The session token no longer lives in `localStorage`: api.crystalprism.io sets an HttpOnly,
    Secure, SameSite=Strict `cp_session` cookie (Path=/api), and every authed fetch sends
    `credentials: 'include'` with no `Authorization` header. Cookie-authed writes need an
    allowlisted Origin. A legacy stored token is exchanged once via `POST /api/session` and deleted;
    the auth.crystalprism.io bridge token goes through the same exchange. Sign-out calls
    `POST /api/logout`. Verified with a 47-check Playwright run against a local API. Commits
    api 32a9a1f, site 0a72fd6.
  - Content-Security-Policy plus `nosniff` and `Referrer-Policy`, served from `_headers`. There is
    no `unsafe-eval` and no inline script: the easel palette `eval` and jscolor's string callbacks
    were rewritten. 0 violations across all 15 pages, including interactions. Commits d8fdb23, 450c0f4.
  - `contains_markup` now rejects only complete tags, `<!--` and HTML entities, so `a<b` saves.
    My Account, the Thought Writer editor and the easel show the server's 400 reason instead of
    failing silently. Commits api 4981639, site d147fe7.
  - Usernames are `encodeURIComponent`-ed in every profile URL. The profile page validates
    `^[a-zA-Z0-9_-]+$` and shows not-found otherwise. `tests/` (`npm test`) holds a committed
    regression test for the `RICH_TEXT_SRC` image allowlist and the username validator, proven to
    go red. Commit 91ae13b.

- **2026-09** **Stored XSS fixed — other users' rich text is sanitized.** Post/comment content and
  titles, drawing titles, and about/name/email were written to `innerHTML` unsanitized on public
  pages, so a `<font>`/`<img>`-carrying post could run script in any reader's session, including
  reading the auth token. Rich text now passes through DOMPurify on read (this repo) and on write
  (api.crystalprism.io) against a shared allowlist; plain fields (names, about) render via
  `textContent` instead. Image `src` inside rich text is restricted to raster
  `data:image/(png|jpeg|gif|webp)` and `https?:` — `data:image/svg+xml` was accepted in review
  round 1 and tightened, since SVG can carry a `<script>`. Verified: 30 real production posts
  render byte-identical DOM and screenshots before/after; a headless-browser XSS sentinel fired on
  7 pages before the fix and 0 after. Commits c6e49dc, 0bddc24. **Username sinks were ruled out of
  scope for that round** (`update_user` didn't validate usernames before 2026-09-06, so a legacy
  row could still hold markup and reach `innerHTML` — post writer/commenter links, the leaderboard
  and gallery artist links, the profile title, and the header's own-username links) — closed
  2026-09 in commit 2ea978e, which switches all of those to `textContent` too. Render is
  byte-identical for the current `^[a-zA-Z0-9_-]+$` format (headless-Chromium parity check on the
  post, gallery, profile and leaderboard pages); the prod backup's 5 users all conform, so 0 legacy
  rows are affected today.

## Next

_Nothing outstanding._

## Declined

- **Redirecting the legacy sign-in / my-account pages to auth.crystalprism.io.** Declined
  2026-10-28: the pages stay and were fixed in place (labels, contrast, busy states, inline errors)
  during the whole-app critique; only /create-account/ redirects.

- **Carrying unsaved drafts across the subdomain move.** Thought Writer drafts and in-progress
  CanvaShare drawings kept in `crystalprism.io` localStorage are unreachable from the new
  subdomains. Declined 2026-10: storage is per-origin, a one-time cross-origin copy needs an iframe
  bridge for a handful of stale drafts, and published work lives in the API, untouched.

## Open questions

_Nothing outstanding._
