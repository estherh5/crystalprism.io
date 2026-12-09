// ~/Developer/crystalprism.io/tools/tours/tours/diversion.mjs
// Tour: diversion — the wall, Streaming to Theaters and back, a filter chip, hold a case, mark one seen,
// "Not interested" and Undo, the title page, then History.
// Assumes a production build on APP_PORT against the demo DB seeded by seeds/diversion.mjs, started with
// ADMIN_EMAIL=demo@example.test and the AUTH_SECRET exported here (the diversion block in README.md has
// the exact environment). Every action writes only to that demo DB. Posters load from TMDB's public image
// host (catalog art, nothing about a person); any other off-box request fails the tour.
import path from 'node:path';
import os from 'node:os';
import { recordTour, beat, glideTo } from '../lib/record.mjs';
import { mintRingSession } from '../lib/session.mjs';
import { startCookieProxy } from '../lib/cookie-proxy.mjs';

// Minting only: the real checkout's next-auth, read-only. The server runs a build in its own dist dir.
const APP_DIR = path.join(os.homedir(), 'Developer/diversion');
const APP_PORT = Number(process.env.APP_PORT ?? 3079);
const PROXY_PORT = Number(process.env.PROXY_PORT ?? 3080);
const LOCAL = new Set(['localhost', '127.0.0.1']);

export default async function run() {
  const now = Date.now();
  const cookie = await mintRingSession({
    appDir: APP_DIR,
    secret: process.env.AUTH_SECRET,
    userId: 'demo-user-diversion',
    email: 'demo@example.test',
    name: 'Demo',
    extraClaims: { 'checkedAt:diversion': now, signedInAt: now, ringCheckedAt: now },
  });
  const proxy = await startCookieProxy({ listenPort: PROXY_PORT, targetPort: APP_PORT, cookieName: cookie.name, cookieValue: cookie.value });
  try {
    return await recordTour({
      name: 'diversion',
      baseURL: `http://localhost:${PROXY_PORT}/`,
      colorScheme: 'light',
      viewport: { width: 1200, height: 675 },
      async tour(page) {
        let offbox = 0;
        await page.route('**/*', (route) => {
          const host = new URL(route.request().url()).hostname;
          if (LOCAL.has(host) || host === 'image.tmdb.org') return route.continue();
          if (host !== 'plausible.crystalprism.io' && host !== 'crystalprism.io') offbox++;
          return route.abort();
        });
        const cases = page.locator('.case');
        // Centre a control before gliding to it: the floating Feedback pill sits bottom-left, over the
        // action buttons of any case scrolled to the bottom edge.
        const act = async (sel) => {
          await page.locator(sel).first().evaluate((el) => el.scrollIntoView({ block: 'center' }));
          await beat(250);
          await glideTo(page, sel, { click: true, steps: 10 });
        };
        await page.waitForSelector('.case img');
        await beat(1000);
        // Streaming to Theaters and back.
        await glideTo(page, '.mode button[title="Theaters"]', { click: true, steps: 10 });
        await page.waitForSelector('.case .showtimes');
        await beat(1000);
        await glideTo(page, '.mode button[title="Streaming"]', { click: true, steps: 10 });
        await page.waitForSelector('.case:not(:has(.showtimes))');
        await beat(200);
        // A filter chip, on and off.
        await glideTo(page, '.chip:has-text("Based on a book")', { click: true, steps: 10 });
        await beat(1000);
        await glideTo(page, '.chip:has-text("Based on a book")', { click: true, steps: 10 });
        await beat(200);
        // Hold the first case, then mark the second one seen.
        const name1 = (await cases.nth(0).locator('.case-name').innerText()).trim();
        await act(`button[aria-label="Want to watch: ${name1}"]`);
        await beat(500);
        const name2 = (await cases.nth(1).locator('.case-name').innerText()).trim();
        await act(`button[aria-label="Seen: ${name2}"]`);
        await beat(600);
        // Not interested, then Undo.
        const name3 = (await cases.nth(2).locator('.case-name').innerText()).trim();
        await act(`button[aria-label="Not interested in ${name3}"]`);
        await beat(400);
        await glideTo(page, '.toast-undo', { click: true, steps: 10 });
        await beat(400);
        // The title page.
        await glideTo(page, `.case:has(button[aria-label="Seen: ${name2}"]) h3 a`, { click: true, steps: 10 });
        await page.waitForURL(/\/title\//, { timeout: 10000, waitUntil: 'commit' });
        await beat(1400);
        // History.
        await glideTo(page, 'nav a:has-text("History")', { click: true, steps: 10 });
        await page.waitForURL(/\/history/, { timeout: 10000, waitUntil: 'commit' });
        await beat(3000);
        if (offbox > 0) throw new Error(`${offbox} off-box request(s) attempted — the demo must stay local.`);
      },
    });
  } finally {
    await proxy.close();
  }
}
