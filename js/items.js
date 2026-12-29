/*
 * items.js - everything a student can place on the mat.
 *
 * To add a new object, add one entry to TYPES:
 *   name, group     label and menu section
 *   defaults        starting settings
 *   controls        sliders shown when it is selected
 *   size(it)        { w, h } or { r } for clicking and outlines
 *   sources(it)     its currents, in its own coordinates (centre 0,0; pole axis +x)
 *   iron(it)        optional soft-iron blocks inside it
 *   about(it)       explanation shown to the student
 * Then add a matching drawing function in draw.js.
 */
(function (root) {
  'use strict';
  const Mag = root.Mag;
  const { sheet, wire } = Mag;

  const MAGNET_SCALE = 0.2;  // strength 5 gives magnetisation 1
  const CURRENT_SCALE = 3;   // amps to model units

  /*
   * Materials. chi says how strongly a material is magnetised by a nearby field.
   * The order iron > steel > cobalt > nickel is a teaching simplification, and real
   * values are far higher; they are softened here so the lines stay readable.
   * Non-magnetic materials do react, but tens of thousands of times too weakly to see.
   * To add a material, add a line here.
   */
  const MATERIALS = {
    iron: { name: 'Iron', chi: 6, color: '#7d8b92', edge: '#aab6bb',
      about: 'Iron makes no field of its own here, but a nearby magnet turns it into a temporary one. Lines are drawn into it, and the side facing the magnet becomes the opposite pole. That is why either pole attracts iron.' },
    steel: { name: 'Steel', chi: 5, color: '#a9b8c2', edge: '#dbe4e9',
      about: 'Steel is mostly iron, so most steel is attracted to magnets. It can also stay magnetised after the magnet is taken away, which iron hardly does. (The lab does not show that part yet.) Some stainless steels are barely magnetic.' },
    nickel: { name: 'Nickel', chi: 2.5, color: '#b5ad93', edge: '#ddd7c2',
      about: 'Nickel is one of the few magnetic metals. Magnets attract it, but less strongly than iron. It is mixed into some strong permanent magnets.' },
    cobalt: { name: 'Cobalt', chi: 4, color: '#7f93b8', edge: '#b3c1dc',
      about: 'Cobalt is a magnetic metal, like iron and nickel. It stays magnetic at very high temperatures, so it is used in magnets for hot places such as motors.' },
    copper: { name: 'Copper', chi: 0, color: '#d58a55', edge: '#f0b88f',
      about: 'Copper is a metal, but a magnet does not attract it. The field lines pass through as if it were not there. Coils are made of copper because it carries current well, not because it is magnetic.' },
    aluminium: { name: 'Aluminium', chi: 0, color: '#d3dadc', edge: '#f5f8f9',
      about: 'Aluminium is a metal, but a magnet does not noticeably attract it. Recycling centres use this: a magnet lifts out the steel cans and leaves the aluminium ones behind.' },
    wood: { name: 'Wood', chi: 0, color: '#b98650', edge: '#dcb384',
      about: 'Wood is not magnetic. The field passes straight through it, so a magnet can still pull on iron from the other side of a wooden table.' },
    plastic: { name: 'Plastic', chi: 0, color: '#c988c4', edge: '#ecc0e8',
      about: 'Plastic is not magnetic. It does not block the field either, so a magnet wrapped in plastic works almost as well as a bare one.' },
  };

  const COIL_R = 44;
  const LOOP_R = 60;

  const strength = { key: 'strength', label: 'Strength', min: 1, max: 10, step: 1, unit: '' };
  const current = (max) => ({ key: 'current', label: 'Current', min: 0, max, step: 0.5, unit: ' A' });
  const turns = { key: 'turns', label: 'Turns of wire', min: 4, max: 24, step: 1, unit: '' };
  const length = (min, max) => ({ key: 'length', label: 'Length', min, max, step: 10, unit: '' });

  function boxSheets(w, h, M) {
    return [sheet(-w / 2, -h / 2, w / 2, -h / 2, -M), sheet(-w / 2, h / 2, w / 2, h / 2, M)];
  }

  /** Points along the bend of a horseshoe magnet, from top leg to bottom leg. */
  const SHOE = { leg: 72, back: -24, mid: 46, half: 18 };

  function shoeSheets(M) {
    const out = [];
    const { leg, back, mid, half } = SHOE;
    const rOut = mid + half, rIn = mid - half;
    out.push(sheet(back, -rOut, leg, -rOut, -M), sheet(back, -rIn, leg, -rIn, M));
    out.push(sheet(back, rIn, leg, rIn, M), sheet(back, rOut, leg, rOut, -M));
    // Around the bend the magnetisation falls as 1/r, so no stray current appears.
    const N = 12;
    for (const [r, sign] of [[rOut, -1], [rIn, 1]]) {
      for (let n = 0; n < N; n++) {
        const a = -Math.PI / 2 - (n / N) * Math.PI, b = -Math.PI / 2 - ((n + 1) / N) * Math.PI;
        const s = sheet(back + r * Math.cos(a), r * Math.sin(a), back + r * Math.cos(b), r * Math.sin(b), 0);
        s.k = (sign * M * mid * (Math.PI / N)) / (2 * s.a);
        out.push(s);
      }
    }
    return out;
  }

  function coilSources(it) {
    const I = it.on ? it.current : 0;
    const K = (CURRENT_SCALE * it.turns * I * (it.flip ? -1 : 1)) / it.length;
    return { sheets: boxSheets(it.length, COIL_R * 2, K), wires: [] };
  }

  const TYPES = {
    bar: {
      name: 'Bar magnet', group: 'Magnets', poles: true,
      defaults: { strength: 5, length: 160 },
      controls: [strength, length(60, 260)],
      size: (it) => ({ w: it.length, h: 46 }),
      sources: (it) => ({
        sheets: boxSheets(it.length, 46, it.strength * MAGNET_SCALE * (it.flip ? -1 : 1)), wires: [],
      }),
      about: () =>
        'Outside the magnet, lines run from north to south. Inside, they run back from south to north, so every line is a closed loop. The field is strongest at the poles, where lines crowd together.',
    },
    horseshoe: {
      name: 'Horseshoe', group: 'Magnets', poles: true,
      defaults: { strength: 5, rot: Math.PI / 2 },
      controls: [strength],
      size: () => ({ w: 160, h: 128 }),
      sources: (it) => ({ sheets: shoeSheets(it.strength * MAGNET_SCALE * (it.flip ? -1 : 1)), wires: [] }),
      about: () =>
        'This is a bar magnet bent round so both poles face the same way. With N and S so close together, the field across the gap between them is strong.',
    },
    earth: {
      name: 'Earth', group: 'Magnets', poles: true, fixed: true,
      defaults: { strength: 4, rot: Math.PI / 2 + 0.2 },
      controls: [strength],
      size: () => ({ r: 92 }),
      sources: (it) => {
        const M = it.strength * MAGNET_SCALE * 0.6 * (it.flip ? -1 : 1), R = 92, N = 32, out = [];
        for (let n = 0; n < N; n++) {
          const a = (n / N) * Math.PI * 2, b = ((n + 1) / N) * Math.PI * 2, m = (a + b) / 2;
          out.push(sheet(R * Math.cos(a), R * Math.sin(a), R * Math.cos(b), R * Math.sin(b), M * Math.sin(m)));
        }
        return { sheets: out, wires: [] };
      },
      about: () =>
        "Earth acts like a giant magnet. A compass needle's north end points towards the Arctic, and opposite poles attract, so there must be a magnetic south pole up there. The real field comes from moving molten iron in the outer core, not a bar magnet.",
    },
    wire: {
      name: 'Straight wire', group: 'Currents', current: true, noRotate: true,
      defaults: { current: 10, on: true, flip: true },
      controls: [current(20)],
      size: () => ({ r: 14 }),
      sources: (it) => ({
        sheets: [], wires: [wire(0, 0, (it.on ? it.current : 0) * CURRENT_SCALE * (it.flip ? -1 : 1), 12)],
      }),
      about: (it) =>
        (it.flip
          ? 'You are looking at the end of the wire. The dot means current is flowing out of the screen towards you. '
          : 'You are looking at the end of the wire. The cross means current is flowing into the screen, away from you. ') +
        'The field circles the wire. Point your right thumb along the current and your fingers curl the way the field goes.',
    },
    loop: {
      name: 'Current loop', group: 'Currents', current: true, poles: true,
      defaults: { current: 10, on: true },
      controls: [current(20)],
      size: () => ({ w: 44, h: LOOP_R * 2 + 24 }),
      sources: (it) => {
        const I = (it.on ? it.current : 0) * CURRENT_SCALE * (it.flip ? -1 : 1);
        return { sheets: [], wires: [wire(0, -LOOP_R, -I, 9), wire(0, LOOP_R, I, 9)] };
      },
      about: () =>
        'Bend a wire into a ring and its circular fields add up through the middle. One face becomes a north pole and the other a south pole: a flat magnet you can switch off.',
    },
    solenoid: {
      name: 'Solenoid', group: 'Currents', current: true, poles: true,
      defaults: { current: 5, turns: 12, length: 220, on: true },
      controls: [current(10), turns, length(100, 320)],
      size: (it) => ({ w: it.length + 16, h: COIL_R * 2 + 14 }),
      sources: coilSources,
      about: () =>
        'A solenoid is a long coil of many loops. Inside, the field is strong and even. Outside, it looks just like a bar magnet. More current, or more turns in the same length, makes it stronger: B = μ₀ × (N ÷ L) × I.',
    },
    electromagnet: {
      name: 'Electromagnet', group: 'Currents', current: true, poles: true,
      defaults: { current: 3, turns: 12, length: 200, on: true },
      controls: [current(10), turns, length(100, 280)],
      size: (it) => ({ w: it.length + 44, h: COIL_R * 2 + 14 }),
      sources: coilSources,
      iron: (it) => [{ x: 0, y: 0, w: it.length + 40, h: 48, nx: Math.round((it.length + 40) / 24), ny: 2, chi: MATERIALS.iron.chi }],
      about: () =>
        "This is a solenoid wrapped round an iron core. The coil's field magnetises the iron, and the iron adds its own much larger field. Switch the current off and it lets go, which is how scrapyard cranes drop cars.",
    },
    compass: {
      name: 'Compass', group: 'Tools', noRotate: true, tool: true,
      defaults: {}, controls: [],
      size: () => ({ r: 24 }),
      sources: () => ({ sheets: [], wires: [] }),
      about: () =>
        'The needle is a tiny magnet that turns to line up with the field. Its red end points the way the field goes. Drag it around a magnet to trace a field line.',
    },
    meter: {
      name: 'Field meter', group: 'Tools', noRotate: true, tool: true,
      defaults: {}, controls: [],
      size: () => ({ r: 30 }),
      sources: () => ({ sheets: [], wires: [] }),
      about: () =>
        'Shows how strong the field is where the crosshair sits. The number is for comparing one place with another; it is not in real units such as tesla.',
    },
  };

  for (const [key, m] of Object.entries(MATERIALS)) {
    TYPES[key] = {
      name: m.name, group: m.chi ? 'Magnetic materials' : 'Non-magnetic materials', material: m,
      defaults: { length: 140 },
      controls: [length(60, 260)],
      size: (it) => ({ w: it.length, h: 40 }),
      sources: () => ({ sheets: [], wires: [] }),
      iron: (it) => (m.chi ? [{ x: 0, y: 0, w: it.length, h: 40, nx: Math.round(it.length / 20), ny: 2, chi: m.chi }] : []),
      about: () => m.about,
    };
  }

  /** The name to show. Mystery blocks keep their secret until revealed. */
  const nameOf = (it) => (it.mystery ? `Mystery block ${it.mystery}` : TYPES[it.type].name);

  let nextId = 1;
  function create(type, x, y, props) {
    return Object.assign({ id: nextId++, type, x, y, rot: 0, flip: false }, TYPES[type].defaults, props);
  }
  function reserveIds(items) {
    for (const it of items) nextId = Math.max(nextId, it.id + 1);
  }

  function place(local, it) {
    const cos = Math.cos(it.rot), sin = Math.sin(it.rot);
    const X = (x, y) => it.x + x * cos - y * sin, Y = (x, y) => it.y + x * sin + y * cos;
    return {
      sheets: local.sheets.map((s) => ({
        cx: X(s.cx, s.cy), cy: Y(s.cx, s.cy),
        ux: s.ux * cos - s.uy * sin, uy: s.ux * sin + s.uy * cos, a: s.a, k: s.k,
      })),
      wires: local.wires.map((w) => wire(X(w.x, w.y), Y(w.x, w.y), w.i, w.r)),
    };
  }

  /** Works out every item's currents, including iron magnetised by the rest. */
  function buildSources(items) {
    const byId = new Map();
    for (const it of items) byId.set(it.id, place(TYPES[it.type].sources(it), it));
    const applied = Mag.mergeSources([...byId.values()]);

    const pieces = [], owners = [];
    for (const it of items) {
      const def = TYPES[it.type];
      if (!def.iron) continue;
      const cos = Math.cos(it.rot), sin = Math.sin(it.rot);
      for (const p of def.iron(it)) {
        pieces.push({ ...p, rot: it.rot, x: it.x + p.x * cos - p.y * sin, y: it.y + p.x * sin + p.y * cos });
        owners.push(it.id);
      }
    }
    Mag.magnetiseIron(pieces, applied).forEach((src, i) => {
      byId.set(owners[i], Mag.mergeSources([byId.get(owners[i]), src]));
    });
    return { byId, all: Mag.mergeSources([...byId.values()]) };
  }

  /** Is world point (x, y) on this item? */
  function hits(it, x, y, pad) {
    const s = TYPES[it.type].size(it);
    const dx = x - it.x, dy = y - it.y;
    if (s.r) return Math.hypot(dx, dy) <= s.r + pad;
    const cos = Math.cos(it.rot), sin = Math.sin(it.rot);
    return Math.abs(dx * cos + dy * sin) <= s.w / 2 + pad && Math.abs(dy * cos - dx * sin) <= s.h / 2 + pad;
  }

  Object.assign(Mag, { TYPES, MATERIALS, nameOf, COIL_R, LOOP_R, SHOE, create, reserveIds, buildSources, hits });
})(typeof globalThis !== 'undefined' ? globalThis : window);
