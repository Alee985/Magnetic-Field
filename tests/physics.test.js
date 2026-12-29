// Run with:  node tests/physics.test.js
require('../js/physics.js');
require('../js/items.js');
const Mag = globalThis.Mag;

let failed = 0;
function check(name, ok, detail) {
  if (!ok) failed++;
  console.log(`${ok ? 'pass' : 'FAIL'}  ${name}${detail ? '  (' + detail + ')' : ''}`);
}
const near = (a, b, tol) => Math.abs(a - b) <= tol;
const at = (items, x, y) => Mag.fieldAt(Mag.buildSources(items).all, x, y);
const force = (items, i) => {
  const s = Mag.buildSources(items);
  const others = items.filter((_, n) => n !== i).map((o) => s.byId.get(o.id));
  return Mag.forceOn(s.byId.get(items[i].id), Mag.mergeSources(others));
};
const make = Mag.create;

// Straight wire: B = I / (2 pi r), and the right-hand rule
{
  const w = { sheets: [], wires: [Mag.wire(0, 0, 10, 5)] };
  const b = Mag.fieldAt(w, 50, 0);
  check('wire obeys B = I / 2 pi r', near(b[1], 10 / (2 * Math.PI * 50), 1e-9) && near(b[0], 0, 1e-9));
  const out = at([make('wire', 0, 0, { flip: true })], 50, 0);
  check('current out of the page circles anticlockwise', out[1] < 0);
}

// Bar magnet directions
{
  const bar = [make('bar', 0, 0)];
  check('field leaves the N end', at(bar, 110, 0)[0] > 0);
  check('field enters the S end', at(bar, -110, 0)[0] > 0);
  check('field beside the magnet runs N to S', at(bar, 0, 80)[0] < 0);
  check('field inside runs S to N', at(bar, 0, 0)[0] > 0);
  check('flipping reverses the field', at([make('bar', 0, 0, { flip: true })], 110, 0)[0] < 0);
}

// Horseshoe: no net current, N leg to S leg across the gap
{
  const src = Mag.TYPES.horseshoe.sources(make('horseshoe', 0, 0));
  const net = src.sheets.reduce((t, s) => t + s.k * 2 * s.a, 0);
  check('horseshoe has no net current', near(net, 0, 1e-6), net.toExponential(1));
  check('horseshoe gap field runs N to S', at([make('horseshoe', 0, 0, { rot: 0 })], 70, 0)[1] > 0);
}

// Solenoid: uniform inside, B close to n I, matches the bar magnet outside
{
  const s = make('solenoid', 0, 0, { length: 320, turns: 24 });
  const n = (3 * 24 * 5) / 320;
  const mid = at([s], 0, 0)[0], off = at([s], 40, 20)[0];
  check('solenoid centre close to mu0 n I', mid > 0.75 * n && mid < n, (mid / n).toFixed(2));
  check('solenoid interior is nearly uniform', near(mid, off, 0.06 * mid));
}

// Earth: compass at the equator points to geographic north (up)
check('compass beside Earth points north', at([make('earth', 0, 0)], 160, 0)[1] < 0);

// Iron
{
  const coil = at([make('solenoid', 0, 0, { length: 200, current: 3 })], 140, 0)[0];
  const em = at([make('electromagnet', 0, 0)], 140, 0)[0];
  check('iron core strengthens the coil', em > 1.8 * coil, (em / coil).toFixed(2) + 'x');
  check('iron alone makes no field', Math.hypot(...at([make('iron', 0, 0)], 90, 0)) < 1e-9);
  // Uniformly magnetised cylinder limit: a square-ish block in a uniform field, B_in/B_0 = mu/(1+chi/2)
  const far = 1e5;
  const plates = { sheets: [Mag.sheet(-far, -400, far, -400, -1), Mag.sheet(-far, 400, far, 400, 1)], wires: [] };
  const p = { x: 0, y: 0, rot: 0, w: 100, h: 100, nx: 6, ny: 6, chi: 6 };
  const inside = Mag.fieldAt(Mag.mergeSources([plates, Mag.magnetiseIron([p], plates)[0]]), 8, 8)[0];
  check('iron block close to textbook value', near(inside, 7 / 4, 0.25), inside.toFixed(2) + ' vs 1.75');
}

// Forces
{
  const attract = [make('bar', -110, 0), make('bar', 110, 0)];
  const f0 = force(attract, 0), f1 = force(attract, 1);
  check('opposite poles attract', f0[0] > 0 && f1[0] < 0, f0[0].toFixed(2));
  check("forces are equal and opposite (Newton's third law)", near(f0[0], -f1[0], 0.03 * Math.abs(f0[0])));
  const repel = [make('bar', -110, 0), make('bar', 110, 0, { flip: true })];
  check('like poles repel', force(repel, 0)[0] < 0 && force(repel, 1)[0] > 0);
  for (const flip of [false, true]) {
    const iron = [make('bar', -110, 0, { flip }), make('iron', 60, 0)];
    check(`iron is attracted by the ${flip ? 'S' : 'N'} pole`, force(iron, 1)[0] < 0 && force(iron, 0)[0] > 0);
  }
  check('wires with the same current direction attract',
    force([make('wire', -50, 0), make('wire', 50, 0)], 0)[0] > 0);
  check('wires with opposite current repel',
    force([make('wire', -50, 0), make('wire', 50, 0, { flip: false })], 0)[0] < 0);
}

// Materials
{
  const pull = (m) => -force([make('bar', -110, 0), make(m, 60, 0)], 1)[0];
  const magnetic = ['iron', 'steel', 'cobalt', 'nickel'].map(pull);
  check('iron > steel > cobalt > nickel, all attracted',
    magnetic.every((f, i) => f > 0.05 && (!i || f < magnetic[i - 1])), magnetic.map((f) => f.toFixed(2)).join(' '));
  const bar = make('bar', -150, 0, { strength: 8 });
  const wall = (m) => at(m ? [bar, make(m, 0, 0, { rot: Math.PI / 2, length: 200 })] : [bar], 110, 0)[0];
  for (const m of ['copper', 'aluminium', 'wood', 'plastic']) {
    check(`${m} feels no force and leaves the field unchanged`, pull(m) === 0 && wall(m) === wall());
  }
  // A single open wall bends the field towards itself; it is not a shield.
  const front = (list) => at(list, -26, 0)[0];
  const gain = front([bar, make('iron', 0, 0, { rot: Math.PI / 2, length: 200 })]) / front([bar]);
  check('an iron wall draws in the field in front of it', gain > 1.2, gain.toFixed(2) + 'x');
  // Mystery blocks: every material must show a visible force when the magnet is brought near
  check('nickel pull is visible at close range', -force([make('bar', -20, 0, { strength: 8 }), make('nickel', 150, 0)], 1)[0] > 0.5);
}

// Grid potential agrees with the exact field, and lines follow B
{
  const items = [make('horseshoe', -150, 40), make('electromagnet', 170, -60, { rot: 0.5 }), make('wire', 0, 180)];
  const src = Mag.buildSources(items).all;
  const step = 5, nx = 200, ny = 120, x0 = -500, y0 = -300;
  const A = new Float64Array(nx * ny);
  const t = process.hrtime.bigint();
  Mag.potentialGrid(src, x0, y0, step, nx, ny, A);
  const t1 = process.hrtime.bigint();
  const lines = Mag.traceLines(A, nx, ny, x0, y0, step, 3);
  const t2 = process.hrtime.bigint();
  let good = 0, total = 0;
  for (const l of lines) {
    for (let i = 3; i + 3 < l.pts.length; i += 7) {
      const [ax, ay] = l.pts[i - 2], [bx, by] = l.pts[i + 2], p = l.pts[i];
      const b = Mag.fieldAt(src, p[0], p[1]);
      const m = Math.hypot(...b) * Math.hypot(bx - ax, by - ay);
      if (m < 1e-6) continue;
      total++;
      if (((bx - ax) * b[0] + (by - ay) * b[1]) / m > 0.9) good++;
    }
  }
  check('field lines run along B', good / total > 0.95, `${good}/${total} points, ${lines.length} lines`);
  console.log(`      timing: grid ${Number(t1 - t) / 1e6} ms, lines ${Number(t2 - t1) / 1e6} ms, ${src.sheets.length} sheets`);
}

console.log(failed ? `\n${failed} check(s) failed` : '\nAll checks passed');
process.exit(failed ? 1 : 0);
