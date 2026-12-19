// Mints an Auth.js session cookie for a fake demo user, so a tour can record an
// authenticated app without anyone typing real credentials.
//
// Two things here are load-bearing and were both learned the hard way:
//
// 1. The token MUST be encoded by the TARGET APP'S OWN next-auth. A copy of
//    @auth/core installed alongside this rig produces a token the app silently
//    rejects (302 to /login, no error) because the bundled versions disagree on
//    the JWE format. So we shell out with cwd set to the app directory.
//
// 2. The salt passed to encode() must equal the cookie NAME — Auth.js derives
//    the key via HKDF(AUTH_SECRET, cookieName). And because tours record the
//    production build, NODE_ENV=production, which means the name carries the
//    `__Secure-` prefix. See <app>/lib/session-cookie.ts.

import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const execFileAsync = promisify(execFile);

/** Cookie name the crystalprism SSO ring uses under a production build. Only the
 *  fallback now, for an app with no lib/session-cookie.ts: see resolveCookieName. */
export const RING_COOKIE_SECURE = '__Secure-crystalprism.session-token';
/** ...and under a dev build. */
export const RING_COOKIE_DEV = 'crystalprism.session-token';

/**
 * The cookie name an app really uses, from its own `lib/session-cookie.ts#sessionCookieConfig`
 * (`web/lib/` for nexus, giftme, space, vantage, glimpse). Tours record the production build, so the
 * default environment is `NODE_ENV: 'production'`; pass 'development' for a dev server. Node
 * imports the plain .ts file directly (types are erased; the file has no imports).
 * Returns undefined when the app has no such file, so the caller keeps its old behavior.
 * @param {string} appDir
 * @param {'production'|'development'} [nodeEnv]
 * @returns {Promise<string | undefined>}
 */
export async function resolveCookieName(appDir, nodeEnv = 'production') {
  for (const rel of ['lib/session-cookie.ts', 'web/lib/session-cookie.ts']) {
    const file = path.join(appDir, rel);
    try {
      await stat(file);
    } catch {
      continue;
    }
    // A child process: a fresh import every call (no module cache to go stale), and the typeless-package
    // warning Node prints when it reparses an app's .ts as ESM stays out of the caller's output.
    const { stdout } = await execFileAsync(process.execPath, [
      '--disable-warning=MODULE_TYPELESS_PACKAGE_JSON',
      '--input-type=module',
      '-e',
      `const { sessionCookieConfig } = await import(${JSON.stringify(pathToFileURL(file).href)});
       process.stdout.write(sessionCookieConfig({ NODE_ENV: ${JSON.stringify(nodeEnv)} }).name);`,
    ]);
    return stdout.trim();
  }
  return undefined;
}

/**
 * First non-empty AUTH_SECRET in the app's OWN env files (`vercel env pull` writes a sensitive
 * variable as an empty string, which must not shadow a real one further down the list).
 * @param {string} appDir
 */
export async function readAppSecret(appDir) {
  for (const f of ['.env.local', '.env', '.env.production.local']) {
    const v = await readEnvVar(path.join(appDir, f), 'AUTH_SECRET');
    if (v) return v;
  }
  return undefined;
}

/** Reads a KEY=value out of an app's env file without loading it into process.env. */
export async function readEnvVar(envPath, key) {
  let text;
  try {
    text = await readFile(envPath, 'utf8');
  } catch {
    return undefined;
  }
  for (const line of text.split('\n')) {
    const m = line.match(/^\s*(?:export\s+)?([A-Z0-9_]+)\s*=\s*(.*)$/);
    if (m && m[1] === key) return m[2].trim().replace(/^["']|["']$/g, '');
  }
  return undefined;
}

const MINT_SCRIPT = `
import { encode } from 'next-auth/jwt';
const [secret, salt, sub, email, name, extra] = process.argv.slice(1);
const now = Math.floor(Date.now() / 1000);
const token = await encode({
  token: { sub, id: sub, email, name, iat: now, exp: now + 86400, ...JSON.parse(extra) },
  secret,
  salt,
});
process.stdout.write(token);
`;

/**
 * @param {object} opts
 * @param {string} opts.appDir      Directory holding the app's package.json + node_modules.
 * @param {string} opts.secret      The app's AUTH_SECRET.
 * @param {string} opts.userId
 * @param {string} opts.email
 * @param {string} [opts.name]
 * @param {string} [opts.cookieName]  Omit it: the name then comes from the app's own session-cookie.ts.
 * @returns {Promise<{name: string, value: string}>}
 */
export async function mintRingSession({
  appDir,
  secret,
  userId,
  email,
  name = 'Demo',
  cookieName,
  extraClaims = {},
}) {
  if (!secret) throw new Error('mintRingSession: AUTH_SECRET is required');
  if (!appDir) throw new Error('mintRingSession: appDir is required');
  cookieName ??= (await resolveCookieName(appDir)) ?? RING_COOKIE_SECURE;

  const { stdout } = await execFileAsync(
    process.execPath,
    [
      '--input-type=module', '-e', MINT_SCRIPT, '--',
      secret, cookieName, userId, email, name, JSON.stringify(extraClaims),
    ],
    { cwd: appDir },
  );

  const value = stdout.trim();
  if (!value) throw new Error('mintRingSession: app produced an empty token');
  return { name: cookieName, value };
}
