// Every page is reachable at more than one URL (`/index.html`, `?drawing=`,
// `?next=`), so each names the one Google should index. Pages whose query
// string IS the content (a post, a profile) name it from main.js once the
// content has loaded; a static tag there would fold every post into one page.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const canonicals = (html) =>
  [...html.matchAll(/<link rel="canonical" href="([^"]*)">/g)].map((m) => m[1]);

const PAGES = {
  'index.html': 'https://crystalprism.io/',
  'privacy/index.html': 'https://crystalprism.io/privacy/',
  'timespace/index.html': 'https://timespace.crystalprism.io/',
  'vicarious/index.html': 'https://vicarious.crystalprism.io/',
  'canvashare/index.html': 'https://canvashare.crystalprism.io/',
  'canvashare/easel/index.html': 'https://canvashare.crystalprism.io/easel/',
  'thought-writer/index.html': 'https://thought-writer.crystalprism.io/',
  'thought-writer/editor/index.html': 'https://thought-writer.crystalprism.io/editor/',
  'shapes-in-rain/index.html': 'https://shapes-in-rain.crystalprism.io/',
  'rhythm-of-life/index.html': 'https://rhythm-of-life.crystalprism.io/',
  'user/my-account/index.html': 'https://account.crystalprism.io/my-account/',
  'user/sign-in/index.html': 'https://account.crystalprism.io/sign-in/',
};

// Named from script, or (create-account) only a hand-off to auth's register page
const NO_STATIC_TAG = [
  'thought-writer/post/index.html', 'user/index.html', 'user/create-account/index.html',
];

test('every page is accounted for', () => {
  const skip = new Set(['node_modules', 'docs', 'tools', 'tests', '.git']);
  const found = [];
  (function walk(dir) {
    for (const e of fs.readdirSync(path.join(root, dir), { withFileTypes: true })) {
      if (e.isDirectory() && !skip.has(e.name)) walk(path.join(dir, e.name));
      else if (e.name === 'index.html') found.push(path.join(dir, e.name));
    }
  })('');
  assert.deepStrictEqual(found.sort(), [...Object.keys(PAGES), ...NO_STATIC_TAG].sort());
});

test('each fixed page names its own clean URL, once', () => {
  for (const [file, url] of Object.entries(PAGES)) {
    assert.deepStrictEqual(canonicals(read(file)), [url], file);
  }
});

test('post, profile and create-account pages carry no static canonical', () => {
  for (const file of NO_STATIC_TAG) {
    assert.deepStrictEqual(canonicals(read(file)), [], file);
  }
});

test('setCanonical adds one tag and reuses it', () => {
  const source = read('common.js').match(/function setCanonical\([\s\S]*?\n}/);
  assert.ok(source, 'common.js defines setCanonical');
  const links = [];
  const document = {
    querySelector: () => links[0] || null,
    createElement: () => ({}),
    head: { appendChild: (el) => links.push(el) },
  };
  vm.runInNewContext(source[0] + '\nsetCanonical("a"); setCanonical("b");', { document });
  assert.strictEqual(links.length, 1);
  assert.strictEqual(links[0].rel, 'canonical');
  assert.strictEqual(links[0].href, 'b');
});

test('the sitemap lists only pages that name themselves canonical', () => {
  const urls = [...read('sitemap.xml').matchAll(/<loc>([^<]*)<\/loc>/g)].map((m) => m[1]);
  assert.ok(urls.length > 0);
  for (const url of urls) assert.ok(Object.values(PAGES).includes(url), url);
  // Signed out, which is how a crawler arrives, it redirects to sign-in
  assert.ok(!urls.includes('https://account.crystalprism.io/my-account/'));
});
