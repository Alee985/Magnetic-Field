// Run with:  node tests/motion.test.js
require('../js/physics.js');
require('../js/items.js');
require('../js/motion.js');
const Mag = globalThis.Mag, make = Mag.create;

let failed = 0;
function check(name, ok, detail) {
  if (!ok) failed++;
  console.log(`${ok ? 'pass' : 'FAIL'}  ${name}${detail !== undefined ? '  (' + detail + ')' : ''}`);
}
const area = { x0: -500, x1: 500, y0: -290, y1: 290 };
function run(items) {
  const start = items.map((i) => ({ x: i.x, y: i.y, rot: i.rot }));
  const m = Mag.startMotion(items, area);
  const t = Date.now();
  let n = 1;
  while (m.step()) n++;
  const moved = items.map((i, k) => Math.hypot(i.x - start[k].x, i.y - start[k].y));
  return { moved, time: m.elapsed, ms: (Date.now() - t) / n, items };
}
const world = (it) => Mag.solids(it).map((p) => p.map(([u, v]) => {
  const c = Math.cos(it.rot), s = Math.sin(it.rot);
  return [it.x + u * c - v * s, it.y + u * s + v * c];
}));
function depth(a, b) {
  let d = 0;
  for (const p of world(a)) for (const q of world(b)) {
    const o = Mag.overlap(p, q);
    if (o) for (const c of o.contacts) d = Math.max(d, c.depth);
  }
  return d;
}
const f1 = (v) => v.toFixed(1);
const rested = (r) => r.time < 14.9;

{
  const [bar, iron, copper, wood] = [make('bar', 0, 0, { strength: 8 }), make('iron', 190, 0), make('copper', -190, 0), make('wood', 0, 120)];
  const r = run([bar, iron, copper, wood]);
  const gap = iron.x - bar.x - 150;
  check('iron and magnet snap together', Math.abs(gap) < 1.5 && rested(r), `gap ${f1(gap)}, ${f1(r.time)} s`);
  check('copper and wood do not move', r.moved[2] === 0 && r.moved[3] === 0);
  check('touching objects do not sink into each other', depth(bar, iron) < 0.6, f1(depth(bar, iron)));
}
{
  const bar = make('bar', 0, 0, { strength: 8, held: true }), iron = make('iron', 190, 0);
  const r = run([bar, iron]);
  check('a held magnet stays and iron comes to it', r.moved[0] === 0 && Math.abs(iron.x - 150) < 1.5, f1(iron.x));
}
{
  const a = make('bar', -120, 0), b = make('bar', 120, 0), r = run([a, b]);
  check('opposite poles snap together', Math.abs(b.x - a.x - 160) < 1.5 && rested(r), `${f1(b.x - a.x)}, ${f1(r.time)} s`);
  check('the pair does not push itself along', Math.abs(a.x + b.x) < 0.5, f1(a.x + b.x));
}
{
  const a = make('bar', -100, 0), b = make('bar', 100, 0, { flip: true }), r = run([a, b]);
  check('like poles push apart, then friction stops them', b.x - a.x > 240 && rested(r) && Math.abs(b.rot) < 0.05, `${f1(b.x - a.x)}, ${f1(r.time)} s`);
}
{
  const a = make('bar', -110, 0, { held: true }), b = make('bar', 110, 0, { flip: true, rot: 0.6 }), r = run([a, b]);
  // Turned round, its S pole faces the held N pole
  const poleX = Math.cos(b.rot) * (b.flip ? -1 : 1);
  check('a tilted like pole swings round and sticks', poleX > 0.9 && Mag.overlap && b.x - a.x < 175 && rested(r), `pole ${poleX.toFixed(2)}, distance ${f1(Math.hypot(b.x - a.x, b.y))}, ${f1(r.time)} s`);
}
{
  const r = run([make('bar', -300, 0), make('iron', 300, 0)]);
  check('distant iron is held by friction', r.moved[0] === 0 && r.moved[1] === 0);
}
{
  const bar = make('bar', -150, 0, { strength: 10, held: true }), wood = make('wood', -30, 0, { rot: Math.PI / 2, length: 160 }), iron = make('iron', 110, 0);
  const r = run([bar, wood, iron]);
  check('iron is pulled up against a wooden wall and stops', Math.abs(iron.x - 60) < 1.5 && depth(wood, iron) < 0.6 && r.moved[1] === 0, f1(iron.x));
}
{
  const coil = make('solenoid', 0, 0, { current: 10, turns: 20, held: true }), iron = make('iron', 150, 0), r = run([coil, iron]);
  check('a coil sucks iron into its middle', Math.abs(iron.x) < 25 && rested(r), `${f1(iron.x)}, ${f1(r.time)} s`);
}
{
  const em = make('electromagnet', 0, 0, { held: true, on: false, current: 6 }), iron = make('iron', 230, 0);
  const off = run([em, iron]).moved[1];
  em.on = true;
  const on = run([em, iron]).moved[1];
  check('electromagnet pulls only when switched on', off === 0 && on > 20, `off ${off}, on ${f1(on)}`);
}
{
  const a = make('wire', -40, 0, { held: true }), b = make('wire', 40, 0);
  run([a, b]);
  check('wires with the same current close up', Math.abs(b.x - a.x - 28) < 1.5, f1(b.x - a.x));
}
{
  // Dropped on top of each other: must untangle and stay finite
  const list = [make('bar', 0, 0), make('iron', 10, 12, { rot: 0.4 }), make('horseshoe', -30, 40), make('nickel', 60, -20)];
  const r = run(list);
  let worst = 0;
  for (let i = 0; i < 4; i++) for (let j = i + 1; j < 4; j++) worst = Math.max(worst, depth(list[i], list[j]));
  check('a messy pile untangles and settles', worst < 1.5 && rested(r) && list.every((i) => Number.isFinite(i.x + i.y + i.rot)), `overlap ${f1(worst)}, ${f1(r.time)} s, ${r.ms.toFixed(2)} ms/step`);
  check('everything stays on the mat', list.every((i) => world(i).flat().every((p) => p[0] > -501 && p[0] < 501 && p[1] > -291 && p[1] < 291)));
}
console.log(failed ? `\n${failed} check(s) failed` : '\nAll checks passed');
process.exit(failed ? 1 : 0);
