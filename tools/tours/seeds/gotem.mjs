// Finds a heap and a drop that win, for the gotem tour: plays the app's own machine, as it ships, without a browser.
//
//   node --no-warnings seeds/gotem.mjs [first seed] [last seed]
//
// Prints each win that still comes out when the aim is a little off or the drop a moment later, since a take is never
// played to the tick. Put one in SEED and AIM of tours/gotem.mjs. Changes nothing.
import { registerHooks, createRequire } from 'node:module';
import path from 'node:path';
import os from 'node:os';
import { pathToFileURL } from 'node:url';

const APP = process.env.GOTEM_DIR ?? path.join(os.homedir(), 'Developer/gotem');
registerHooks({ resolve: (s, c, next) => next(/^\.\.?\/.*(?<!\.(ts|mjs|js))$/.test(s) ? `${s}.ts` : s, c) });
const load = (file) => import(pathToFileURL(path.join(APP, file)));
const { default: RAPIER } = await import(pathToFileURL(createRequire(path.join(APP, 'package.json')).resolve('@dimforge/rapier3d-compat')));
await RAPIER.init();
const { CHARMS } = await load('lib/charms.ts');
const { createMachine, settle } = await load('lib/machine/physics.ts');
const { xToTravel, zToTravel } = await load('lib/machine/knobs.ts');

const first = Number(process.argv[2] ?? 1);
const last = Number(process.argv[3] ?? 40);
const OFF = [[0, 0, 0], [0.004, 0, 1], [-0.004, 0, 2], [0, 0.004, 3], [0, -0.004, 5]];

function drop(seed, heap, x, z, late) {
  const m = createMachine(RAPIER, seed, heap);
  const won = [];
  let s;
  for (let i = 0; i < 180 + late; i++) s = m.tick({ xTravel: x, zTravel: z, drop: false });
  s = m.tick({ xTravel: x, zTravel: z, drop: true });
  while (s.cycle.phase !== 'idle') {
    s = m.tick({ xTravel: x, zTravel: z, drop: false });
    won.push(...s.won);
  }
  m.dispose();
  return won;
}

for (let seed = first; seed <= last; seed++) {
  const heap = settle(RAPIER, seed);
  const seen = createMachine(RAPIER, seed, heap);
  const charms = seen.snapshot().charms;
  seen.dispose();
  for (const c of charms) {
    const x = Number(xToTravel(c.p[0]).toFixed(3));
    const z = Number(zToTravel(c.p[2]).toFixed(3));
    if (x < 0.4 || x > 0.95 || z < 0.05 || z > 0.95 || c.p[1] < 0.6) continue; // far enough to see it travel, on top
    let wins = 0;
    for (const [dx, dz, late] of OFF) {
      if (drop(seed, heap, x + dx, z + dz, late).length === 0) break;
      wins++;
    }
    if (wins === OFF.length) console.log(`SEED=${seed} AIM_X=${x} AIM_Z=${z}  ${CHARMS[c.kind].id}`);
  }
}
