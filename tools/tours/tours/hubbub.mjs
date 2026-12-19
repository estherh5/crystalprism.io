// Tour: hubbub — Today: check off a reminder and a step, scroll the people, open a goal, then People.
// Assumes a production build on APP_PORT against the demo DB seeded by seeds/hubbub.mjs, built in a copy
// with the AUTH_SECRET exported here (the hubbub block in README.md). Re-seed before every take.
import path from 'node:path';
import os from 'node:os';
import { recordTour, beat, glideTo, glideScroll } from '../lib/record.mjs';
import { mintRingSession, readAppSecret } from '../lib/session.mjs';
import { startCookieProxy } from '../lib/cookie-proxy.mjs';

const APP_DIR = path.join(os.homedir(), 'Developer/hubbub');
const APP_PORT = Number(process.env.APP_PORT ?? 3528);
const PROXY_PORT = Number(process.env.PROXY_PORT ?? 3529);

export default async function run() {
  const now = Date.now();
  const cookie = await mintRingSession({
    appDir: APP_DIR, secret: await readAppSecret(APP_DIR), userId: 'demo@crystalprism.io',
    email: 'demo@crystalprism.io', name: 'Demo',
    extraClaims: { 'checkedAt:hubbub': now, signedInAt: now, ringCheckedAt: now },
  });
  const proxy = await startCookieProxy({ listenPort: PROXY_PORT, targetPort: APP_PORT, cookieName: cookie.name, cookieValue: cookie.value });
  try {
    return await recordTour({
      name: 'hubbub',
      baseURL: `http://localhost:${PROXY_PORT}/today`,
      colorScheme: 'light',
      viewport: { width: 1200, height: 675 },
      async tour(page) {
        await page.route('**/*', (route) =>
          ['localhost', '127.0.0.1'].includes(new URL(route.request().url()).hostname) ? route.continue() : route.abort());
        await beat(1200);
        await glideTo(page, 'button[aria-label="Finish: Take vitamins"]', { click: true });
        await beat(900);
        await glideTo(page, 'button[aria-label="Finish: Pick up the new glasses"]', { click: true });
        await beat(1600);
        await glideScroll(page, 420);
        await beat(900);
        await glideScroll(page, -420);
        await beat(300);
        await glideTo(page, 'a.gl-title:has-text("driver")', { click: true });
        await page.waitForURL(/\/goals\//, { waitUntil: 'commit' });
        await beat(2200);
        await glideTo(page, 'nav a:has-text("People")', { click: true });
        await page.waitForURL(/\/people$/, { waitUntil: 'commit' });
        await beat(3000);
      },
    });
  } finally {
    await proxy.close();
  }
}
