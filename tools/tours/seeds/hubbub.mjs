// Seeds a throwaway demo DB for Hubbub. EVERY PERSON, GOAL AND REMINDER IS INVENTED.
// Writes only to the file: URL in DATABASE_URL (run hubbub's `node scripts/migrate.mjs` there first),
// and refuses a database that already has people in it: delete the file to re-seed.
import { createRequire } from "node:module";
const { createClient } = createRequire(`${process.env.HOME}/Developer/hubbub/package.json`)("@libsql/client");
const url = process.env.DATABASE_URL ?? "";
if (!url.startsWith("file:")) throw new Error("seeds/hubbub only ever targets a local file: database.");
const adminEmail = process.env.ADMIN_EMAIL?.toLowerCase();
if (!adminEmail) throw new Error("ADMIN_EMAIL is not set; pass --env-file=.env.local");

const client = createClient({ url });
if ((await client.execute("SELECT COUNT(*) AS n FROM person")).rows[0].n > 0) throw new Error("This database already has people. Seed a fresh one.");

const DAY = 86_400_000;
const now = Date.now();
const zoneDay = (offset) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit" }).format(now + offset * DAY);
const id = () => crypto.randomUUID();

async function user(email, name, seesAll) {
  const found = (await client.execute({ sql: "SELECT id FROM `user` WHERE email = ?", args: [email] })).rows[0];
  if (found) {
    if (seesAll) await client.execute({ sql: "UPDATE `user` SET seesAll = 1 WHERE id = ?", args: [found.id] });
    return found.id;
  }
  const uid = id();
  await client.execute({ sql: "INSERT INTO `user` (id, email, name, createdAt, seesAll) VALUES (?, ?, ?, ?, ?)", args: [uid, email, name, now, seesAll ? 1 : 0] });
  return uid;
}
const boss = await user(adminEmail, "Demo", true);
const stmts = [];
const person = (name, color, selfUserId = null) => { const pid = id(); stmts.push({ sql: "INSERT INTO person (id, name, color, createdBy, createdAt, selfUserId) VALUES (?, ?, ?, ?, ?, ?)", args: [pid, name, color, boss, now, selfUserId] }); return pid; };
const note = (personId, body, visibleToPerson, by = boss, daysAgo = 0) => stmts.push({ sql: "INSERT INTO good_to_know (id, personId, body, visibleToPerson, createdBy, createdAt, updatedAt) VALUES (?, ?, ?, ?, ?, ?, ?)", args: [id(), personId, body, visibleToPerson ? 1 : 0, by, now - daysAgo * DAY, now - daysAgo * DAY] });
const group = (name, color) => { const gid = id(); stmts.push({ sql: "INSERT INTO `group` (id, name, color, createdBy, createdAt) VALUES (?, ?, ?, ?, ?)", args: [gid, name, color, boss, now] }); return gid; };
/* steps: [title, { note, startBy, dueOn, done: dayOffset }] */
function goal(owner, title, steps, { note = null, movedDaysAgo = 0 } = {}) {
  const gid = id();
  const [col, val] = owner.person ? ["personId", owner.person] : ["groupId", owner.group];
  stmts.push({ sql: `INSERT INTO goal (id, ${col}, title, note, createdBy, createdAt, movedAt) VALUES (?, ?, ?, ?, ?, ?, ?)`, args: [gid, val, title, note, boss, now - 40 * DAY, now - movedDaysAgo * DAY] });
  steps.forEach(([t, o = {}], i) => stmts.push({
    sql: "INSERT INTO step (id, goalId, title, note, position, startBy, dueOn, doneOn, doneBy, createdAt, updatedAt) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
    args: [id(), gid, t, o.note ?? null, i, o.startBy ?? null, o.dueOn ?? null, o.done === undefined ? null : zoneDay(o.done), o.done === undefined ? null : boss, now - 40 * DAY, now],
  }));
}

const nora = person("Nora", "butter");
const theo = person("Theo", "blue");
const june = person("Aunt June", "lilac");
const family = group("The Parkers", "green");

goal({ person: nora }, "Get a driver's license", [
  ["Find an eye doctor", { done: -12 }], ["Go to the eye doctor", { done: -3 }],
  ["Pick up the new glasses", { startBy: zoneDay(0), dueOn: zoneDay(2) }],
  ["Physical at the doctor", { startBy: zoneDay(5), dueOn: zoneDay(19) }],
  ["Get the learner's permit"], ["Sign up for driving school"],
]);
goal({ person: theo }, "Move into the new apartment", [
  ["Book the movers", { done: -20 }], ["Change the address", { done: -9 }],
  ["Pack the kitchen", { startBy: zoneDay(0) }], ["Pack the books"], ["Hand back the keys", { dueOn: zoneDay(12) }],
]);
goal({ person: june }, "See the cardiologist", [["Call for an appointment", { startBy: zoneDay(-2) }], ["Send over old records"], ["Go to the visit"]], { movedDaysAgo: 24 });
goal({ group: family }, "Plan the reunion weekend", [["Pick a date", { done: -4 }], ["Find a house for everyone", { startBy: zoneDay(0), dueOn: zoneDay(10) }], ["Send the invitations"], ["Plan the meals"]]);
for (const p of [nora, theo]) stmts.push({ sql: "INSERT INTO group_person (groupId, personId) VALUES (?, ?)", args: [family, p] });

const weekday = (day) => new Date(`${day}T00:00:00Z`).getUTCDay();
const remind = (userId, title, schedule, doneToday = false) => {
  const rid = id();
  stmts.push({ sql: "INSERT INTO reminder (id, userId, title, schedule, createdAt, updatedAt) VALUES (?, ?, ?, ?, ?, ?)", args: [rid, userId, title, JSON.stringify(schedule), now, now] });
  if (doneToday) stmts.push({ sql: "INSERT INTO reminder_done (reminderId, day, createdAt) VALUES (?, ?, ?)", args: [rid, zoneDay(0), now] });
};
remind(boss, "Take vitamins", { kind: "daily" });
remind(boss, "Water the plants", { kind: "weekly", days: [weekday(zoneDay(0))], every: 1, startsOn: null });
remind(boss, "Call Grandma", { kind: "weekly", days: [weekday(zoneDay(0))], every: 1, startsOn: null });
await client.batch(stmts, "write");
console.log("seeded 3 people, 1 group, 4 goals, 3 reminders");
