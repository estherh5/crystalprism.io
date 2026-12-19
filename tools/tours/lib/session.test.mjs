// Run: node --test lib/session.test.mjs
// resolveCookieName must follow whatever the app's own lib/session-cookie.ts says, so a tool needs no edit when
// an app moves from the shared ring cookie to its own.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { resolveCookieName, readAppSecret } from './session.mjs';

const SHARED = `export function sessionCookieConfig(env: { NODE_ENV?: string; VERCEL_ENV?: string }) {
  const secure = env.NODE_ENV === "production";
  return { name: \`\${secure ? "__Secure-" : ""}crystalprism.session-token\`, options: { secure } };
}
`;
const FENCED = `export function sessionCookieConfig(env: { NODE_ENV?: string }) {
  const secure = env.NODE_ENV === "production";
  return {
    name: \`\${secure ? "__Host-" : ""}demo.session-token\` as "__Host-demo.session-token" | "demo.session-token",
    options: { secure },
  };
}
`;

async function app(rel, source) {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'cookie-fixture-'));
  await mkdir(path.join(dir, rel), { recursive: true });
  await writeFile(path.join(dir, rel, 'session-cookie.ts'), source);
  return dir;
}

test('shared shape', async () => {
  const dir = await app('lib', SHARED);
  assert.equal(await resolveCookieName(dir), '__Secure-crystalprism.session-token');
  assert.equal(await resolveCookieName(dir, 'development'), 'crystalprism.session-token');
  await rm(dir, { recursive: true });
});

test('fenced shape, in web/lib', async () => {
  const dir = await app('web/lib', FENCED);
  assert.equal(await resolveCookieName(dir), '__Host-demo.session-token');
  assert.equal(await resolveCookieName(dir, 'development'), 'demo.session-token');
  await rm(dir, { recursive: true });
});

test('an edit to the file is seen on the next call (cutover with no tool edit)', async () => {
  const dir = await app('lib', SHARED);
  assert.equal(await resolveCookieName(dir), '__Secure-crystalprism.session-token');
  await new Promise((r) => setTimeout(r, 20));
  await writeFile(path.join(dir, 'lib', 'session-cookie.ts'), FENCED);
  assert.equal(await resolveCookieName(dir), '__Host-demo.session-token');
  await rm(dir, { recursive: true });
});

test('no session-cookie.ts: undefined, so the caller keeps its old behavior', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'cookie-fixture-'));
  assert.equal(await resolveCookieName(dir), undefined);
  await rm(dir, { recursive: true });
});

test('readAppSecret skips an empty value and reads the next file', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'cookie-fixture-'));
  await writeFile(path.join(dir, '.env.local'), 'AUTH_SECRET=""\n');
  await writeFile(path.join(dir, '.env'), 'AUTH_SECRET=fixture-value\n');
  assert.equal(await readAppSecret(dir), 'fixture-value');
  await rm(dir, { recursive: true });
});
