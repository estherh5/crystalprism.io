#!/usr/bin/env node
// Captures the projects-page tile image for an app.
//
// The tile grid centres each item in its flex row, so an image whose aspect
// ratio differs from its neighbours' sits with visible gaps above and below.
// 17 of the 21 tiles are exactly 458x376, so that is the house size and every
// new one must match it. Capturing at 1374x1128 (the same 1.218 ratio, 3x up)
// and scaling down keeps the text crisp instead of squashing a widescreen shot.
//
// An app may set `cssWidth` to be laid out narrower than that. The physical
// capture stays 1374x1128 either way — the device scale factor absorbs the
// difference — so only the CSS breakpoints the page sees change, not the
// sharpness. It exists because a screen whose content is much wider than it is
// tall (tide's overview is a four-column row of blocks) leaves the bottom
// two thirds of a 1.218-ratio tile empty, while the same screen at its own
// two-column breakpoint fills it.
//
//   node capture-tile.mjs <app>

import { chromium } from 'playwright';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import os from 'node:os';
import { mintRingSession, readEnvVar, readAppSecret } from './lib/session.mjs';
import { startCookieProxy } from './lib/cookie-proxy.mjs';
import { SEED, shelf } from './tours/gotem.mjs';

const execFileAsync = promisify(execFile);
const HERE = path.dirname(fileURLToPath(import.meta.url));
const IMAGES = path.resolve(HERE, '../../images');

export const TILE_W = 458;
export const TILE_H = 376;
const CAPTURE_W = TILE_W * 3;
const CAPTURE_H = TILE_H * 3;

const APPS = {
  space: {
    dir: 'Developer/space/web', appPort: 3210, proxyPort: 3211,
    userId: 'demo-user-space', route: '/board', wait: '.sq',
  },
  nexus: {
    dir: 'Developer/nexus/web', appPort: 3220, proxyPort: 3221,
    userId: 'demo-user-nexus', route: '/sky', wait: '.sky-node',
  },
  savor: {
    dir: 'Developer/savor', appPort: 3230, proxyPort: 3231,
    userId: 'demo-user-savor', route: '/', wait: '.nav-item',
  },
  giftme: {
    dir: 'Developer/giftme/web', appPort: 3240, proxyPort: 3241,
    userId: 'demo-user-giftme', route: '/', wait: '.nav-link',
  },
  vitals: {
    dir: 'Developer/vitals', appPort: 3250, proxyPort: 3251,
    // The patient's SLUG, not `/p/<uuid>`. That older shape still resolves, but
    // only as a client-side redirect — capturing it races the redirect against
    // the `wait` selector. Must match the slug seeds/vitals.mjs writes.
    userId: 'demo-user-vitals', route: '/rosemary/labs', wait: 'svg',
    extraClaims: { role: 'admin' },
  },
  tide: {
    dir: 'Developer/tide', appPort: 3260, proxyPort: 3261,
    userId: 'demo-user-tide', route: '/overview', wait: '.blk',
    // Below 720px the overview grid drops from four columns to two, which is
    // what turns a wide strip of blocks into a tile-shaped screen. 620 rather
    // than 700 for where it puts the fold: the fixed FAB and feedback pill sit
    // over the top edge of the "Against my limits" block instead of on top of
    // its rows, so nothing legible is covered up.
    cssWidth: 620,
  },
  vantage: {
    dir: 'Developer/vantage/web', appPort: 3270, proxyPort: 3271,
    userId: 'demo-user-vantage', route: '/a/river', wait: '.wall-cell img',
  },
  flare: {
    dir: 'Developer/flare', appPort: 3280, proxyPort: 3281,
    userId: 'demo-user-flare', route: '/', wait: '.row',
    // Not on the crystalprism SSO ring: no custom cookie name, so @auth/core's
    // own default applies and drops the `__Secure-` prefix over http. The `uid`
    // claim is what flare's session callback reads session.user.id from, and the
    // email has to match the ADMIN_EMAIL the server was started with.
    cookieName: 'authjs.session-token',
    email: 'demo@pinelight.dev',
    extraClaims: { uid: 'demo-user-flare' },
    // The queue is a wide ledger; at the full 1374 CSS px the tile would be four
    // rows adrift in a field of cream. 760 keeps the desktop row grid and fills
    // the 458x376 frame with the header, the filter band and five rows.
    cssWidth: 760,
  },
  glimpse: {
    dir: 'Developer/glimpse/web', appPort: 3290, proxyPort: 3291,
    userId: 'demo-user-glimpse', route: '/', wait: '.sheet[data-packed="1"]',
    // On the crystalprism SSO ring (2026-11): the default ring cookie applies. The
    // email has to equal the ADMIN_EMAIL the server was started with, because every
    // screen but `/s/[token]` is owner-only and 404s anyone else.
    extraClaims: { 'checkedAt:glimpse': Date.now() },
    // TUNED FOR O2, 2026-09-01. The hero-and-inserts backglass this used to be
    // framed for is gone: the gallery is now a pink-hour sky over a brick
    // facade of justified courses, and the tile has to carry both halves — a
    // wall of windows with no sky above it is a contact sheet, and a sky with
    // one course under it is a masthead.
    //
    // The sheet is packed on the CLIENT (a course is a function of the
    // viewport), so `wait` is the `data-packed` flag rather than a tile: before
    // it flips, a course may WRAP and the capture is short unjustified lines.
    //
    // 45 is the only scroll that buys wall without breaking something. At 0 the
    // masthead takes 60% of the tile and one course survives, which reads as a
    // masthead with a strip of pictures under it. 110 and 170 were both tried:
    // 110 cuts the wordmark through the middle, which reads as a broken capture
    // rather than a crop, and 170 clears it entirely and takes the identity
    // with it. 45 lifts the kicker off the top and keeps `Glimpse.` whole with
    // air above it, which buys a full course plus the next one breaking in.
    //
    // NARROWER IS WORSE HERE, WHICH IS THE OPPOSITE OF TIDE. 640 and 560 were
    // both tried: the wordmark is `clamp(44px,9vw,124px)` and barely shrinks,
    // while the filter bar wraps to two lines, so a narrower layout pushes the
    // facade DOWN and shows less of it. And the wall itself has a floor — the
    // packer caps a course at `width / 3.6` so a floor is never one window
    // wide — so squeezing the measure trades windows per floor for nothing.
    //
    // The wall is small because the demo library is four clips, not because the
    // framing is wrong. Seeding more would buy more courses than any amount of
    // scrolling can.
    cssWidth: 760,
    scrollY: 45,
  },
  menagerie: {
    dir: 'Developer/menagerie', appPort: 3310, proxyPort: 3311,
    userId: 'demo@crystalprism.io', route: '/', wait: '.roster-grid .card img',
    // On the crystalprism SSO ring (2026-11): the default ring cookie applies.
    // ADMIN_EMAIL must equal demo@crystalprism.io or every page 307s to /login?removed=1.
    // 1024 is the first width where the Roster runs 4 columns: the crown, the headline,
    // the chip rail and a full row of cards fit the 458x376 frame.
    cssWidth: 1024,
    // A card with a clip, caught mid-blink (the clips are ~4s; the eyes close
    // around 1.5s in), so the tile shows the wall coming to life, not a poster.
    hover: '.roster-grid .card:has(video[data-clip-src])',
    hoverMs: 1500,
  },
  toile: {
    dir: 'Developer/toile', appPort: 3320, proxyPort: 3321,
    userId: 'demo@crystalprism.io', route: '/', wait: '.home-hero-stage svg',
    // On the crystalprism SSO ring (2026-11): the default ring cookie applies.
    // ADMIN_EMAIL must equal demo@crystalprism.io. Export the demo AUTH_SECRET
    // inline for both the server and this script: it wins over toile/.env.local.
    // The cutting table: hero card, four ways in, then Designs / Swatches /
    // Inspiration. Tried 1374, 1180, 1140, 1100, 1024 and 860. Below ~1150 the
    // ways go 2x2 and the columns stack, so the tile ends mid-Swatches with no
    // inspiration at all (1024 and 1100 fill the frame but show half the page;
    // 860 is just the hero). 1374 shows everything but small, the bottom ~40%
    // empty pink. 1180 is the narrowest width that keeps all of it on one
    // screen, every part legible, the bottom ~25% still empty because the page
    // ends there; scrollY cannot help a page that short.
    cssWidth: 1180,
  },
  passage: {
    // Minting runs against the real checkout's next-auth (read-only); the
    // SERVER runs from a copy, because launchd's passage-web serves
    // ~/Developer/passage/.next and a build there would replace her live one.
    dir: 'Developer/passage', appPort: 3330, proxyPort: 3331,
    userId: 'demo-user-passage', route: '/trips/trip-lisbon',
    wait: '.maplibregl-canvas',
    // On the SSO ring. Stamping all three of passage's own claims keeps every
    // session read local: without `ringCheckedAt` the server asks the ring
    // endpoint on crystalprism.io whether this invented session is current.
    extraClaims: { 'checkedAt:passage': Date.now(), signedInAt: Date.now(), ringCheckedAt: Date.now() },
    // 1100 keeps the masthead stamp and the trip map side by side with the
    // page's own max-w-5xl column filling the frame. scrollY 110 lifts the
    // app header off the top so the itinerary map lands whole under the title.
    cssWidth: 1100,
    scrollY: 110,
  },
  yayday: {
    dir: 'Developer/yayday', appPort: 3269, proxyPort: 3268,
    userId: 'demo@crystalprism.io', route: '/', wait: '.sun-title',
    // On the SSO ring: the default ring cookie applies, and ADMIN_EMAIL must equal
    // demo@crystalprism.io. Identity is the EMAIL (auth.config.ts), never `sub`.
    // Stamping all three of yayday's claims keeps every session read local: without
    // `ringCheckedAt` the server asks auth.crystalprism.io about an invented session.
    extraClaims: { 'checkedAt:yayday': Date.now(), signedInAt: Date.now(), ringCheckedAt: Date.now() },
    // 1100 keeps the desktop two-column Home (the sun and terraces left, Add an idea
    // right) and fills the frame down to the footer. 1374 left the bottom quarter empty
    // pink; 1000 and 860 drop to the phone layout, where the fixed Feedback pill and the
    // capture bar land on the Bucket list terrace.
    cssWidth: 1100,
  },
  aerie: {
    dir: 'Developer/aerie', appPort: 3418, proxyPort: 3419,
    userId: 'demo-user-aerie', route: '/', wait: '.model-stage svg',
    // On the SSO ring: the default ring cookie applies, and ADMIN_EMAIL must equal
    // demo@crystalprism.io. All three of aerie's claims keep every session read local.
    // The server runs with NEXT_DIST_DIR=.next-demo, STORAGE_DISK=1 and AUTH_SECRET exported
    // here too (see the aerie block in README.md).
    extraClaims: { 'checkedAt:aerie': Date.now(), signedInAt: Date.now(), ringCheckedAt: Date.now() },
    // 860 keeps the whole Home card (title, 3D/Flat toggle, the lit apartment) in one
    // frame at the tile's ratio; scrollY lifts the search row off the top.
    cssWidth: 860,
    scrollY: 170,
  },
  tastebuds: {
    dir: 'Developer/tastebuds', appPort: 3478, proxyPort: 3479,
    userId: 'demo-user-tastebuds', route: '/', wait: '.place',
    // On the SSO ring: the default ring cookie applies, and ADMIN_EMAIL must equal
    // demo@crystalprism.io. All three of tastebuds' claims keep every session read local.
    // AUTH_SECRET is exported inline for the demo server (see the tastebuds block in README.md).
    extraClaims: { 'checkedAt:tastebuds': Date.now(), signedInAt: Date.now(), ringCheckedAt: Date.now() },
    // 1100 keeps the wordmark, the sun and two columns of place cards in one frame at the tile's ratio
    // (900 pushed the cards below the fold behind the stacked filters; 1374 made the text tiny).
    cssWidth: 1100,
  },
  palette: {
    // Minting runs against the real checkout's next-auth (read-only); the SERVER runs
    // from a copy (see the palette block in README.md), so a demo build never lands in
    // ~/Developer/palette/.next. Palette's own session cookie (its lib/session-cookie.ts), and
    // ADMIN_EMAIL must equal demo@crystalprism.io. A session needs a receipt; the stamps keep
    // reads local, so auth is never asked about this one.
    dir: 'Developer/palette', appPort: 3488, proxyPort: 3489,
    userId: 'demo@crystalprism.io', route: '/', wait: '.pcard img',
    extraClaims: {
      'checkedAt:palette': Date.now(), signedInAt: Date.now(), receipt: 'tour',
      ssoCheckedAt: Date.now(), ssoConfirmedAt: Date.now(),
    },
    cssWidth: 1100,
  },
  latent: {
    // Minting runs against the real checkout's next-auth (read-only); the SERVER runs from a COPY
    // (see the latent block in README.md), so a demo build never lands in ~/Developer/latent/.next.
    // On the SSO ring: the default ring cookie applies, and ADMIN_EMAIL must equal
    // demo@crystalprism.io. All three claims keep session reads local.
    dir: 'Developer/latent', appPort: 3498, proxyPort: 3499,
    userId: 'demo-user-latent', route: '/t/demo-thought-01', wait: '.pgframe',
    extraClaims: { 'checkedAt:latent': Date.now(), signedInAt: Date.now(), ringCheckedAt: Date.now() },
    cssWidth: 1100,
  },
  reference: {
    // Minting runs against the real checkout's next-auth (read-only); the SERVER runs from a COPY
    // (see the reference block in README.md), so a demo build never lands in
    // ~/Developer/reference/.next. On the SSO ring: the default ring cookie applies, and
    // ADMIN_EMAIL must equal demo@crystalprism.io. All three claims keep session reads local.
    dir: 'Developer/reference', appPort: 3508, proxyPort: 3509,
    userId: 'demo-user-reference', route: '/home', wait: '.cab-list h3',
    extraClaims: { 'checkedAt:reference': Date.now(), signedInAt: Date.now(), ringCheckedAt: Date.now() },
    // E4 Sage & Coral is the app's fixed identity (its icon and wordmark); without this the tile
    // would land on whichever of the nine palettes the launch picked.
    initScript: "try{localStorage.setItem('reference:palette:keep','E4')}catch(e){}",
    cssWidth: 1100,
  },
  pigeonhole: {
    // Minting runs against the real checkout's next-auth (read-only); the SERVER runs from a COPY
    // (see the pigeonhole block in README.md), so a demo build never lands in
    // ~/Developer/pigeonhole/.next. On the SSO ring: the default ring cookie applies, and
    // ADMIN_EMAIL must equal demo@crystalprism.io. All three claims keep session reads local.
    dir: 'Developer/pigeonhole', appPort: 3518, proxyPort: 3519,
    userId: 'demo-user-pigeonhole', route: '/home', wait: '.env-title',
    extraClaims: { 'checkedAt:pigeonhole': Date.now(), signedInAt: Date.now(), ringCheckedAt: Date.now() },
    cssWidth: 1100,
  },
  diversion: {
    // Minting runs against the real checkout's next-auth (read-only); the SERVER is a production build
    // in NEXT_DIST_DIR=.next-demo against /tmp/diversion-demo.db (see the diversion block in README.md).
    // ADMIN_EMAIL must equal demo@example.test. All three claims keep session reads local.
    dir: 'Developer/diversion', appPort: 3079, proxyPort: 3080,
    userId: 'demo-user-diversion', email: 'demo@example.test', route: '/', wait: '.case',
    extraClaims: { 'checkedAt:diversion': Date.now(), signedInAt: Date.now(), ringCheckedAt: Date.now() },
    cssWidth: 1440,
  },
  hubbub: {
    // Minting runs against the real checkout's next-auth (read-only); the SERVER runs from a COPY
    // (see the hubbub block in README.md). ADMIN_EMAIL must equal demo@crystalprism.io.
    dir: 'Developer/hubbub', appPort: 3528, proxyPort: 3529,
    userId: 'demo@crystalprism.io', route: '/today', wait: '.gl-title',
    extraClaims: { 'checkedAt:hubbub': Date.now(), signedInAt: Date.now(), ringCheckedAt: Date.now() },
    cssWidth: 1100,
  },
  gotem: {
    // Anyone can play, so nobody is signed in; the shelf is the browser's own (see the gotem block in README.md).
    signedOut: true, appPort: 3971, proxyPort: 3971, route: `/?seed=${SEED}`, wait: '.drop[aria-disabled="false"]',
    initScript: shelf,
    launch: { channel: 'chrome', args: ['--use-angle=metal'] }, // the heap is drawn with WebGL
    cssWidth: 1100,
  },
};

const name = process.argv[2];
const cfg = APPS[name];
if (!cfg) {
  console.error(`usage: node capture-tile.mjs <${Object.keys(APPS).join('|')}>`);
  process.exit(1);
}

// An app anyone can open signed out needs no session and no proxy: its proxyPort is its own port.
const cookie = cfg.signedOut ? null : await mint();
const proxy = cookie && await startCookieProxy({
  listenPort: cfg.proxyPort,
  targetPort: cfg.appPort,
  cookieName: cookie.name,
  cookieValue: cookie.value,
});

async function mint() {
  const appDir = path.join(os.homedir(), cfg.dir);
  // vantage keeps its secret only in .env.production.local, so all three are tried.
  // An inline AUTH_SECRET wins over all of them: flare keeps no env file at all —
  // its demo server is started with a throwaway secret on the command line.
  // The four apps with their own cookie and secret (project A, fence the sensitive apps) never take the
  // exported AUTH_SECRET: it may hold the shared ring secret. Their secret comes from their own env file.
  const OWN_SECRET_APPS = new Set(['vitals', 'nexus', 'hubbub', 'passage']);
  const secret = OWN_SECRET_APPS.has(name)
    ? await readAppSecret(appDir)
    : process.env.AUTH_SECRET ||
    (await readEnvVar(path.join(appDir, '.env.local'), 'AUTH_SECRET')) ||
    (await readEnvVar(path.join(appDir, '.env'), 'AUTH_SECRET')) ||
    (await readEnvVar(path.join(appDir, '.env.production.local'), 'AUTH_SECRET'));

  return mintRingSession({
    appDir,
    secret,
    userId: cfg.userId,
    email: cfg.email ?? 'demo@crystalprism.io',
    name: 'Demo',
    // Unset: mintRingSession reads the name from the app's own lib/session-cookie.ts.
    ...(cfg.cookieName ? { cookieName: cfg.cookieName } : {}),
    extraClaims: cfg.extraClaims ?? {},
  });
}

// Lay out at cssWidth, but always land 1374 physical pixels wide: the scale
// factor takes up the slack, so a narrower layout costs nothing in sharpness.
const cssWidth = cfg.cssWidth ?? CAPTURE_W;
const cssHeight = Math.round(cssWidth * (TILE_H / TILE_W));

const browser = await chromium.launch({ ...cfg.launch, args: ['--hide-scrollbars', ...(cfg.launch?.args ?? [])] });
const context = await browser.newContext({
  viewport: { width: cssWidth, height: cssHeight },
  deviceScaleFactor: CAPTURE_W / cssWidth,
  colorScheme: name === 'nexus' || name === 'vantage' ? 'dark' : 'light',
});
// An app may set `initScript` to run before any page script: reference picks one of
// nine palettes at random on each launch, so the tile pins its fixed identity palette.
if (cfg.initScript) await context.addInitScript(cfg.initScript);
const page = await context.newPage();

const raw = path.join(HERE, 'raw', `tile-${name}.png`);
await page.goto(`http://localhost:${cfg.proxyPort}${cfg.route}`, { waitUntil: 'networkidle' });
await page.waitForSelector(cfg.wait, { timeout: 15000 });
await page.evaluate(() => document.fonts?.ready);
// An app may set `scrollY` to shift the frame down the page. `cssWidth` is the
// wrong tool when what fills the viewport is stacked vertically rather than
// laid out wide: glimpse's hero sizes itself to the viewport, so narrowing the
// layout shrinks the hero and the grid below it in step and the fold does not
// move. Scrolling is the only thing that does.
if (cfg.scrollY) {
  await page.evaluate((y) => window.scrollTo(0, y), cfg.scrollY);
  await new Promise((r) => setTimeout(r, 400));
}
await new Promise((r) => setTimeout(r, 1200));
// An app may set `hover` to rest the pointer on an element before the shot, and
// `hoverMs` to wait that long after: menagerie's wall plays a card's clip on
// hover, so the tile catches a frame from the middle of it, not the poster.
if (cfg.hover) {
  await page.hover(cfg.hover);
  await new Promise((r) => setTimeout(r, cfg.hoverMs ?? 1000));
}
await page.screenshot({ path: raw });

await browser.close();
await proxy?.close();

const out = path.join(IMAGES, `${name}.png`);
await execFileAsync('ffmpeg', ['-y', '-i', raw, '-vf', `scale=${TILE_W}:${TILE_H}:flags=lanczos`, out]);

const { stdout } = await execFileAsync('ffprobe', [
  '-v', 'error', '-select_streams', 'v:0',
  '-show_entries', 'stream=width,height', '-of', 'csv=p=0', out,
]);
console.log(`${name}.png -> ${stdout.trim()}`);
