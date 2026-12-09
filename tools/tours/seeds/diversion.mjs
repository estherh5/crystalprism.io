// ~/Developer/crystalprism.io/tools/tours/seeds/diversion.mjs
// Seeds a throwaway demo DB for Diversion. EVERYTHING ABOUT PEOPLE IS INVENTED: the user, the holds, the
// watches, the ratings, the lists and the hidden titles below are made up. The ONLY thing copied from
// anywhere is the shared CATALOG (titles, attrs, services, availability, theatrical, runs, seasons,
// episodes): public TMDB / IMDb data, copied read-only from a local Diversion verify DB named in
// CATALOG_DB. No user table, list, watch, rating, invite, import or feedback row is read from it.
// Writes ONLY to the file: URL in DATABASE_URL (run `node scripts/migrate.mjs` there first, with the
// same DATABASE_URL). Re-runnable: it clears the demo user's rows first.
import { createClient } from '@libsql/client';
import { randomUUID } from 'node:crypto';

const url = process.env.DATABASE_URL;
if (!url || !url.startsWith('file:')) throw new Error(`refusing to seed: DATABASE_URL must be a file: URL, got ${url}`);
const catalog = process.env.CATALOG_DB;
if (!catalog) throw new Error('CATALOG_DB must name a local Diversion SQLite file to copy catalog rows from');
const db = createClient({ url });

const OWNER = 'demo-user-diversion';
const EMAIL = 'demo@example.test';
const DAY = 86_400_000;
const now = Date.now();
const iso = (ago) => new Date(now - ago * DAY).toISOString().slice(0, 10);

// Catalog: only these tables, copied whole when the demo DB has none of it yet.
const have = await db.execute('select count(*) as n from titles');
if (Number(have.rows[0].n) === 0) {
  await db.execute(`attach database '${catalog.replace(/'/g, "''")}' as src`);
  for (const t of ['services', 'titles', 'title_attrs', 'availability', 'theatrical', 'service_runs', 'seasons', 'episodes']) {
    await db.execute(`insert into main.${t} select * from src.${t}`);
  }
  await db.execute('detach database src');
}

// Clear the invented person's rows so a take can be re-run.
for (const sql of [
  'delete from list_items where list_id in (select id from lists where owner_id = ?)',
  'delete from list_members where list_id in (select id from lists where owner_id = ?)',
  'delete from lists where owner_id = ?',
  'delete from watches where user_id = ?', 'delete from ratings where user_id = ?',
  'delete from hidden_titles where user_id = ?', 'delete from saved_views where user_id = ?',
  'delete from user_services where user_id = ?', 'delete from users where id = ?',
]) await db.execute({ sql, args: [OWNER] });

await db.execute({ sql: "insert into users (id, email, name, created_at, region) values (?, ?, 'Demo', ?, 'US')", args: [OWNER, EMAIL, now - 60 * DAY] });
for (const s of ['nfx', 'hbo', 'atv']) await db.execute({ sql: 'insert into user_services (user_id, service_id, added_on) values (?, ?, ?)', args: [OWNER, s, iso(60)] });
await db.execute({
  sql: "insert into saved_views (id, user_id, name, filters, is_default, position) values (?, ?, 'Good picks', ?, 1, 0)",
  args: [randomUUID(), OWNER, JSON.stringify({ yearFrom: 2000, imdbMin: 6 })],
});

// Titles that are NOT this month's arrivals, so the top of the wall stays clean for the tour to act on.
const older = async (kind, n, offset = 0) => (await db.execute({
  sql: `select id from titles where kind = ? and imdb_votes > 200000 and poster_path is not null and year < 2018
        and id not in (select title_id from availability where first_seen >= ? and baseline = 0)
        and id not in (select title_id from theatrical)
        order by imdb_rating desc, id limit ? offset ?`,
  args: [kind, iso(14), n, offset],
})).rows.map((r) => String(r.id));

const seen = [...await older('movie', 6), ...await older('tv', 2)];
const want = [...await older('movie', 6, 6)];
const night = [...await older('movie', 5, 12)];
const hidden = await older('movie', 2, 20);

for (const [i, id] of seen.entries()) {
  await db.execute({ sql: "insert into watches (id, user_id, title_id, watched_on, precision, source, created_at) values (?, ?, ?, ?, 'exact', 'hand', ?)", args: [randomUUID(), OWNER, id, iso(4 + i * 9), now - i * DAY] });
}
for (const [i, id] of seen.entries()) {
  await db.execute({ sql: 'insert or ignore into ratings (user_id, title_id, season_number, stars, imported, updated_at) values (?, ?, 0, ?, 0, ?)', args: [OWNER, id, [5, 4, 4, 5, 3, 4, 5, 4][i], now - i * DAY] });
}
for (const id of hidden) await db.execute({ sql: 'insert into hidden_titles (user_id, title_id, created_at) values (?, ?, ?)', args: [OWNER, id, now - 3 * DAY] });

async function makeList(kind, name, ids) {
  const id = randomUUID();
  await db.execute({ sql: 'insert into lists (id, owner_id, kind, name, created_at) values (?, ?, ?, ?, ?)', args: [id, OWNER, kind, name, now - 30 * DAY] });
  await db.execute({ sql: "insert into list_members (list_id, user_id, role) values (?, ?, 'owner')", args: [id, OWNER] });
  for (const [i, t] of ids.entries()) await db.execute({ sql: 'insert into list_items (id, list_id, title_id, added_by, added_at) values (?, ?, ?, ?, ?)', args: [randomUUID(), id, t, OWNER, now - (20 - i) * DAY] });
}
await makeList('want', 'Want to watch', want);
await makeList('rewatch', 'Rewatch', seen.slice(0, 2));
await makeList('custom', 'Friday movie night', night);

const q = async (s) => (await db.execute(s)).rows[0];
console.log('demo user rows:', JSON.stringify({ seen: seen.length, want: want.length, night: night.length, hidden: hidden.length }));
console.log('catalog:', JSON.stringify(await q('select (select count(*) from titles) t, (select count(*) from availability) a, (select count(*) from theatrical) th')));
