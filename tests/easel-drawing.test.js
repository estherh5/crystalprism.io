// Drives the REAL easel page in headless Chromium, on its production host with
// the API and stored image mocked. The image bucket sends no CORS headers, so
// a canvas can only take a saved drawing through the same-origin /drawings/
// proxy in `_redirects`; asking the bucket directly fails for every visitor.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');

const root = path.resolve(__dirname, '..');
const HOST = 'https://canvashare.crystalprism.io';
const BUCKET = 'https://pub-c9b5723f298a4cf6aad261c2475fe2b4.r2.dev/canvashare/';
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.json': 'application/json' };
const RED = '<svg xmlns="http://www.w3.org/2000/svg" width="400" height="400"><rect width="400" height="400" fill="#f00"/></svg>';
let browser;

test.before(async () => { browser = await chromium.launch(); });
test.after(async () => { await browser.close(); });

// `image(n)` answers the nth request for the stored drawing
async function openEasel(image) {
  const page = await browser.newPage();
  page.errors = [];
  page.imageRequests = [];
  page.on('pageerror', (e) => page.errors.push(e.message));
  await page.addInitScript(() => {
    class Stage { constructor(c) { this.canvas = c; } enableDOMEvents() {} addEventListener() {} addChild() {} update() {} toDataURL() { return this.canvas.toDataURL(); } }
    window.createjs = { Stage, Shape: class {}, Touch: { enable() {} } };
    window.canvg = () => {};
    window.Snap = (sel) => ({
      circle() {
        const node = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
        const el = { node, attr(a) { for (const k in a) node.setAttribute(k, a[k]); return el; } };
        return el;
      },
      append(node) { document.querySelector(sel).appendChild(node); },
    });
  });
  await page.route('**/*', (route) => {
    const url = new URL(route.request().url());
    if (url.origin === HOST) {
      if (url.pathname.startsWith('/drawings/')) {
        page.imageRequests.push(url.pathname);
        return image(page.imageRequests.length, route);
      }
      let file = path.join(root, 'canvashare', url.pathname);
      if (file.endsWith('/')) file += 'index.html';
      if (!fs.existsSync(file)) file = path.join(root, url.pathname);
      if (!fs.existsSync(file)) return route.fulfill({ status: 404, body: '' });
      return route.fulfill({ contentType: types[path.extname(file)] || 'application/octet-stream', body: fs.readFileSync(file) });
    }
    const cors = { 'Access-Control-Allow-Origin': HOST, 'Access-Control-Allow-Credentials': 'true' };
    if (url.pathname.endsWith('/canvashare/drawing/abc123') && route.request().method() === 'GET') {
      return route.fulfill({ headers: cors, contentType: 'application/json', body: JSON.stringify({ url: BUCKET + 'abc123.png', title: 'Red', views: 1 }) });
    }
    // A signed-out visitor on a healthy API; CDN scripts are stubbed above
    if (url.pathname.endsWith('/ping')) return route.fulfill({ headers: cors, body: 'Success' });
    if (/^(api|auth)\./.test(url.hostname)) return route.fulfill({ status: 401, headers: cors, body: '' });
    return route.abort();
  });
  await page.goto(HOST + '/easel/?drawing=abc123');
  return page;
}

const paint = (route) => route.fulfill({ contentType: 'image/svg+xml', body: RED });
const isRed = () => {
  const [r, g, b, a] = document.getElementById('canvas').getContext('2d').getImageData(200, 200, 1, 1).data;
  return r === 255 && g === 0 && b === 0 && a === 255;
};

test('a saved drawing opens on the canvas, however slowly it arrives', async () => {
  const page = await openEasel((n, route) => setTimeout(() => paint(route), 900));
  await page.getByText('Loading drawing…').waitFor({ timeout: 5000 });
  await page.waitForFunction(isRed, null, { timeout: 8000 });
  assert.strictEqual(page.imageRequests[0], '/drawings/abc123.png');
  // Readable pixels are what Post and Download need
  assert.match(await page.evaluate(() => document.getElementById('canvas').toDataURL()), /^data:image\/png/);
  assert.strictEqual(await page.locator('#canvas-slot .slot-status').count(), 0);
  assert.deepStrictEqual(page.errors, []);
  await page.close();
});

test('an image that fails says so, and Retry opens it', async () => {
  const page = await openEasel((n, route) => (n === 1 ? route.fulfill({ status: 500, body: '' }) : paint(route)));
  await page.getByText("Couldn't load this drawing.").waitFor({ timeout: 8000 });
  await page.locator('#canvas-slot').getByRole('button', { name: 'Retry' }).click();
  await page.waitForFunction(isRed, null, { timeout: 8000 });
  assert.strictEqual(await page.locator('#current-palette .paint').count(), 6);
  assert.deepStrictEqual(page.errors, []);
  await page.close();
});

test('_redirects proxies /drawings/ to the bucket ahead of the app rewrite', () => {
  const lines = fs.readFileSync(path.join(root, '_redirects'), 'utf8').split('\n');
  const proxy = lines.indexOf(`${HOST}/drawings/*  ${BUCKET}:splat  200!`);
  assert.ok(proxy > -1);
  assert.ok(proxy < lines.indexOf(`${HOST}/*  /canvashare/:splat  200!`));
});
