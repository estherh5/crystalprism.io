// Tour: gotem — turn both knobs, drop the claw, and the charm that comes out joins the shelf.
// Assumes a production build on APP_PORT (the gotem block in README.md). Nobody signs in: the shelf is the
// browser's own, and starts with four invented wins. SEED fixes the heap, so AIM is a drop that wins on it. The win is
// played by the real physics, never scripted: a take without one throws, and is shot again.
import { recordTour, beat, glideTo } from '../lib/record.mjs';

const APP_PORT = Number(process.env.APP_PORT ?? 3971);
export const SEED = Number(process.env.SEED ?? 8);
const AIM = { x: Number(process.env.AIM_X ?? 0.826), z: Number(process.env.AIM_Z ?? 0.359) };

const hour = 3600000;
const now = Date.now();
const wins = ['duck', 'ribo', 'teapot', 'cloudy'].map((charm, i) => ({
  id: `demo${i}`, charm, wonAt: now - (90 - i * 20) * hour, tryNo: 4 + i * 6,
}));
export const shelf = `localStorage.getItem('gotem:shelf:v1') || localStorage.setItem('gotem:shelf:v1', ${JSON.stringify(
  JSON.stringify({ v: 1, batches: [{ batchId: 'demo', tries: 27, wins }] }))})`;

// Turns a knob the way a finger does: around its middle, from wherever its mark points. 1.5 turns is the whole way.
async function turnTo(page, label, travel) {
  const dial = page.locator(`[role="slider"][aria-label="${label}"]`);
  const box = await dial.boundingBox();
  const cx = box.x + box.width / 2;
  const cy = box.y + box.height / 2;
  const r = box.width * 0.33;
  const from = -Math.PI / 2;
  const whole = (travel - 0.5) * 1.5 * 2 * Math.PI;
  const at = (a) => [cx + r * Math.cos(a), cy + r * Math.sin(a)];
  await page.mouse.move(...at(from), { steps: 16 });
  await beat(150);
  await page.mouse.down();
  const steps = 44;
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    await page.mouse.move(...at(from + whole * (t * t * (3 - 2 * t))));
    await beat(20);
  }
  await page.mouse.up();
  return Number(await dial.getAttribute('aria-valuenow'));
}

export default async function run() {
  return recordTour({
    name: 'gotem',
    baseURL: `http://localhost:${APP_PORT}/?seed=${SEED}`,
    colorScheme: 'light',
    viewport: { width: 1200, height: 675 },
    initScript: shelf,
    launch: { channel: 'chrome', args: ['--use-angle=metal'] }, // the heap is drawn with WebGL
    async tour(page) {
      await page.route('**/*', (route) =>
        ['localhost', '127.0.0.1'].includes(new URL(route.request().url()).hostname) ? route.continue() : route.abort());
      await page.waitForSelector('.drop[aria-disabled="false"]');
      await beat(500);
      const x = await turnTo(page, 'Left · Right', AIM.x);
      await beat(200);
      const z = await turnTo(page, 'Back · Front', AIM.z);
      console.log(`  knobs at ${x} and ${z}`);
      await glideTo(page, '.drop', { click: true });
      await page.waitForFunction(() => /Got one/.test(document.querySelector('.result')?.textContent ?? ''), null, { timeout: 15000 })
        .catch(() => { throw new Error('nothing came out on this take: record again, or choose another SEED and aim'); });
      await beat(5000);
    },
  });
}
