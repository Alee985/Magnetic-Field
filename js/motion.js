/*
 * motion.js - moves objects under magnetic forces, with friction and collisions.
 * No drawing or page code in here, so it can be tested on its own.
 *
 * Objects slide on a mat with friction: speed follows force, and a pull that is
 * too weak to beat friction moves nothing. Units are model units, not real ones.
 */
(function (root) {
  'use strict';
  const Mag = root.Mag;

  const FRICTION = 0.15;      // smallest force that can start something sliding
  const TWIST_FRICTION = 0.3; // smallest torque, per unit of object length
  const SPEED = 110;          // sliding speed for each unit of force beyond friction
  const TURN = 0.6;           // turning is damped more than sliding
  const MAX_SPEED = 700, MAX_SPIN = 7;
  const RESPONSE = 0.12;      // seconds to get up to speed
  const STEP = 1 / 120;

  /** Can magnetism move this item? Non-magnetic materials, Earth and tools stay put. */
  function canMove(it) {
    const def = Mag.TYPES[it.type];
    return !def.tool && !def.fixed && !(def.material && !def.material.chi);
  }
  const isFree = (it) => canMove(it) && !it.held;

  /* ---------- Forces between pairs ---------- */
  /** Force on own from other, and its turning effect about (0, 0). */
  function pairForce(own, other) {
    let fx = 0, fy = 0, t = 0;
    const push = (x, y, i) => {
      const b = Mag.fieldAt(other, x, y), px = -i * b[1], py = i * b[0];
      fx += px; fy += py; t += x * py - y * px;
    };
    const N = 6;
    for (const s of own.sheets) {
      if (s.k === 0) continue;
      const dI = (s.k * 2 * s.a) / N;
      for (let n = 0; n < N; n++) {
        const d = s.a * (((n + 0.5) / N) * 2 - 1);
        push(s.cx + s.ux * d, s.cy + s.uy * d, dI);
      }
    }
    for (const w of own.wires) if (w.i) push(w.x, w.y, w.i);
    return [fx, fy, t];
  }

  const hasField = (src) => src.sheets.some((s) => s.k) || src.wires.some((w) => w.i);

  /** Net [fx, fy, torque] on every item that is not a tool. */
  function interactions(items, byId) {
    const out = new Map();
    for (const it of items) if (!Mag.TYPES[it.type].tool) out.set(it.id, [0, 0, 0]);
    const active = items.filter((it) => hasField(byId.get(it.id)));
    for (let a = 0; a < active.length; a++) {
      for (let b = a + 1; b < active.length; b++) {
        const A = active[a], B = active[b], sa = byId.get(A.id), sb = byId.get(B.id);
        const p = pairForce(sa, sb), q = pairForce(sb, sa);
        // Average the two so every pair obeys Newton's third law exactly.
        // Otherwise objects stuck together could slowly push themselves along.
        const f = [(p[0] - q[0]) / 2, (p[1] - q[1]) / 2, (p[2] - q[2]) / 2];
        const fa = out.get(A.id), fb = out.get(B.id);
        fa[0] += f[0]; fa[1] += f[1]; fa[2] += f[2] - (A.x * f[1] - A.y * f[0]);
        fb[0] -= f[0]; fb[1] -= f[1]; fb[2] -= f[2] - (B.x * f[1] - B.y * f[0]);
      }
    }
    return out;
  }

  /* ---------- Shapes ---------- */
  const box = (x, y, w, h) => [[x - w / 2, y - h / 2], [x + w / 2, y - h / 2], [x + w / 2, y + h / 2], [x - w / 2, y + h / 2]];
  function disc(x, y, r, n) {
    return Array.from({ length: n }, (_, i) => [x + r * Math.cos((i * 2 * Math.PI) / n), y + r * Math.sin((i * 2 * Math.PI) / n)]);
  }
  function shoe() {
    const { leg, back, mid, half } = Mag.SHOE, ro = mid + half, ri = mid - half, N = 6;
    const out = [box((leg + back) / 2, -mid, leg - back, 2 * half), box((leg + back) / 2, mid, leg - back, 2 * half)];
    for (let n = 0; n < N; n++) {
      const a = Math.PI / 2 + (n * Math.PI) / N, b = a + Math.PI / N;
      const P = (r, t) => [back + r * Math.cos(t), r * Math.sin(t)];
      out.push([P(ro, a), P(ro, b), P(ri, b), P(ri, a)]);
    }
    return out;
  }

  /** Solid parts in the item's own coordinates. Coils are hollow, so iron can slide in. */
  function solids(it) {
    const R = Mag.COIL_R;
    switch (it.type) {
      case 'wire': return [disc(0, 0, 14, 12)];
      case 'loop': return [disc(0, -Mag.LOOP_R, 11, 12), disc(0, Mag.LOOP_R, 11, 12)];
      case 'earth': return [disc(0, 0, 92, 28)];
      case 'horseshoe': return shoe();
      case 'solenoid': return [box(0, -R, it.length + 8, 10), box(0, R, it.length + 8, 10)];
      case 'electromagnet': return [box(0, 0, it.length + 8, 2 * R + 10), box(0, 0, it.length + 40, 48)];
      default: { const s = Mag.TYPES[it.type].size(it); return [box(0, 0, s.w, s.h)]; }
    }
  }

  function makeBody(it) {
    const s = Mag.TYPES[it.type].size(it), parts = solids(it), free = isFree(it);
    const w = s.r ? s.r * 2 : s.w, h = s.r ? s.r * 2 : s.h;
    return {
      it, parts, free, vx: 0, vy: 0, spin: 0, size: Math.max(w, h),
      radius: Math.max(...parts.flat().map((p) => Math.hypot(p[0], p[1]))),
      im: free ? 1 : 0,
      ii: free && !Mag.TYPES[it.type].noRotate ? 12 / (w * w + h * h) : 0,
    };
  }
  function worldParts(b) {
    const c = Math.cos(b.it.rot), s = Math.sin(b.it.rot), { x, y } = b.it;
    return b.parts.map((p) => p.map(([u, v]) => [x + u * c - v * s, y + u * s + v * c]));
  }

  /* ---------- Collisions ---------- */
  function deepestFace(A, B) {
    let best = -Infinity, face = -1, normal = null;
    for (let i = 0; i < A.length; i++) {
      const p = A[i], q = A[(i + 1) % A.length], len = Math.hypot(q[0] - p[0], q[1] - p[1]);
      const n = [(q[1] - p[1]) / len, -(q[0] - p[0]) / len];
      let sep = Infinity;
      for (const v of B) sep = Math.min(sep, n[0] * (v[0] - p[0]) + n[1] * (v[1] - p[1]));
      if (sep > best) { best = sep; face = i; normal = n; }
    }
    return { sep: best, face, n: normal };
  }

  /** Overlap between two convex shapes: direction (A to B) and up to two contact points. */
  function overlap(A, B) {
    const fa = deepestFace(A, B);
    if (fa.sep >= 0) return null;
    const fb = deepestFace(B, A);
    if (fb.sep >= 0) return null;
    const flip = fb.sep > fa.sep + 0.01;
    const ref = flip ? B : A, inc = flip ? A : B, f = flip ? fb : fa;
    const p = ref[f.face], q = ref[(f.face + 1) % ref.length];
    // Face of the other shape that looks back at us most directly
    let k = 0, low = Infinity;
    for (let i = 0; i < inc.length; i++) {
      const u = inc[i], v = inc[(i + 1) % inc.length], len = Math.hypot(v[0] - u[0], v[1] - u[1]);
      const d = (f.n[0] * (v[1] - u[1]) - f.n[1] * (v[0] - u[0])) / len;
      if (d < low) { low = d; k = i; }
    }
    let pts = [inc[k], inc[(k + 1) % inc.length]];
    const len = Math.hypot(q[0] - p[0], q[1] - p[1]), t = [(q[0] - p[0]) / len, (q[1] - p[1]) / len];
    for (const [sign, end] of [[1, p], [-1, q]]) {
      const d = pts.map((v) => sign * (t[0] * (v[0] - end[0]) + t[1] * (v[1] - end[1])));
      if (d[0] < 0 && d[1] < 0) return null;
      if (d[0] < 0 || d[1] < 0) {
        const m = d[0] / (d[0] - d[1]);
        const cut = [pts[0][0] + (pts[1][0] - pts[0][0]) * m, pts[0][1] + (pts[1][1] - pts[0][1]) * m];
        pts = d[0] < 0 ? [cut, pts[1]] : [pts[0], cut];
      }
    }
    const contacts = [];
    for (const v of pts) {
      const depth = -(f.n[0] * (v[0] - p[0]) + f.n[1] * (v[1] - p[1]));
      if (depth > 0) contacts.push({ x: v[0], y: v[1], depth });
    }
    return { n: flip ? [-f.n[0], -f.n[1]] : f.n, contacts };
  }

  /** Pushes overlapping objects apart. Returns the pairs that touched. */
  function separate(bodies) {
    const pairs = new Set();
    for (let pass = 0; pass < 4; pass++) {
      let touching = false;
      for (let a = 0; a < bodies.length; a++) {
        for (let b = a + 1; b < bodies.length; b++) {
          const A = bodies[a], B = bodies[b];
          if (!A.free && !B.free) continue;
          if (Math.hypot(A.it.x - B.it.x, A.it.y - B.it.y) > A.radius + B.radius) continue;
          for (let i = 0; i < A.parts.length; i++) {
            for (let j = 0; j < B.parts.length; j++) {
              const hit = overlap(worldParts(A)[i], worldParts(B)[j]);
              if (!hit) continue;
              touching = true;
              pairs.add(a * 1000 + b);
              const [nx, ny] = hit.n;
              for (const c of hit.contacts) {
                const ra = (c.x - A.it.x) * ny - (c.y - A.it.y) * nx;
                const rb = (c.x - B.it.x) * ny - (c.y - B.it.y) * nx;
                const w = A.im + B.im + ra * ra * A.ii + rb * rb * B.ii;
                const push = (0.6 * Math.min(4, Math.max(0, c.depth - 0.05))) / w;
                A.it.x -= nx * push * A.im; A.it.y -= ny * push * A.im; A.it.rot -= ra * push * A.ii;
                B.it.x += nx * push * B.im; B.it.y += ny * push * B.im; B.it.rot += rb * push * B.ii;
              }
            }
          }
        }
      }
      if (!touching) break;
    }
    return [...pairs].map((p) => [Math.floor(p / 1000), p % 1000]);
  }

  /**
   * Objects stuck together pull only on each other, so the group as a whole must
   * not wander or spin by itself. Remove any shared motion that nothing outside
   * the group is causing.
   */
  function stopGroupDrift(bodies, before, pairs, forces) {
    const group = bodies.map((_, i) => i);
    const find = (i) => { while (group[i] !== i) i = group[i]; return i; };
    for (const [a, b] of pairs) group[find(a)] = find(b);
    const sets = new Map();
    bodies.forEach((b, i) => { const g = find(i); sets.set(g, [...(sets.get(g) || []), i]); });
    for (const ids of sets.values()) {
      if (ids.length < 2 || ids.some((i) => !bodies[i].free)) continue;
      const n = ids.length;
      let cx = 0, cy = 0, dx = 0, dy = 0, fx = 0, fy = 0, size = 0;
      for (const i of ids) {
        const b = bodies[i], w = before[i], f = forces.get(b.it.id);
        cx += w[0] / n; cy += w[1] / n;
        dx += (b.it.x - w[0]) / n; dy += (b.it.y - w[1]) / n;
        fx += f[0]; fy += f[1]; size += b.size;
      }
      let torque = 0, turn = 0, inertia = 0;
      for (const i of ids) {
        const b = bodies[i], w = before[i], f = forces.get(b.it.id), rx = w[0] - cx, ry = w[1] - cy;
        torque += f[2] + rx * f[1] - ry * f[0];
        turn += rx * (b.it.y - w[1] - dy) - ry * (b.it.x - w[0] - dx) + (b.ii ? (b.it.rot - w[2]) / b.ii : 0);
        inertia += rx * rx + ry * ry + (b.ii ? 1 / b.ii : 0);
      }
      if (Math.hypot(fx, fy) > FRICTION * n) dx = dy = 0;
      const spin = Math.abs(torque) > TWIST_FRICTION * size ? 0 : turn / inertia;
      for (const i of ids) {
        const b = bodies[i], w = before[i];
        b.it.x -= dx - spin * (w[1] - cy);
        b.it.y -= dy + spin * (w[0] - cx);
        if (b.ii) b.it.rot -= spin;
      }
    }
  }

  function stayInside(b, area) {
    if (!area) return;
    const pts = worldParts(b).flat(), xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
    const shift = (lo, hi, min, max) => (hi - lo > max - min ? 0 : lo < min ? min - lo : hi > max ? max - hi : 0);
    b.it.x += shift(Math.min(...xs), Math.max(...xs), area.x0, area.x1);
    b.it.y += shift(Math.min(...ys), Math.max(...ys), area.y0, area.y1);
  }

  /** Starts a run. Call step() until it returns false (everything has come to rest). */
  function startMotion(items, area) {
    const bodies = items.filter((it) => !Mag.TYPES[it.type].tool).map(makeBody);
    const pose = () => bodies.map((b) => [b.it.x, b.it.y, b.it.rot]);
    let elapsed = 0, marked = 0, mark = pose(), last = 0;
    const limit = (v, max) => Math.max(-max, Math.min(max, v));

    function step() {
      const forces = interactions(items, Mag.buildSources(items).byId);
      const before = pose();
      const ease = STEP / RESPONSE;
      for (const b of bodies) {
        if (!b.free) continue;
        const [fx, fy, t] = forces.get(b.it.id), f = Math.hypot(fx, fy);
        const go = f > FRICTION ? Math.min(MAX_SPEED, SPEED * (f - FRICTION)) / f : 0;
        b.vx += (fx * go - b.vx) * ease;
        b.vy += (fy * go - b.vy) * ease;
        const twist = Math.sign(t) * Math.max(0, Math.abs(t) - TWIST_FRICTION * b.size);
        b.spin += (limit(twist * SPEED * TURN * b.ii, MAX_SPIN) - b.spin) * ease;
        b.it.x += b.vx * STEP; b.it.y += b.vy * STEP; b.it.rot += b.spin * STEP;
      }
      stopGroupDrift(bodies, before, separate(bodies), forces);
      bodies.forEach((b, i) => {
        if (!b.free) return;
        stayInside(b, area);
        const dx = b.it.x - before[i][0], dy = b.it.y - before[i][1], dr = b.it.rot - before[i][2];
        // Collisions change speed too, but must never add any.
        const cap = (now, was) => (Math.abs(now) < Math.abs(was) || now * was < 0 ? (now * was < 0 ? 0 : now) : was);
        b.vx = cap(dx / STEP, b.vx); b.vy = cap(dy / STEP, b.vy); b.spin = cap(dr / STEP, b.spin);
      });
      elapsed += STEP;
      // At rest once movement has nearly died away (but not while still speeding up).
      if (elapsed - marked < 0.4) return true;
      const now = pose();
      const travelled = Math.max(0, ...now.map((p, i) =>
        Math.hypot(p[0] - mark[i][0], p[1] - mark[i][1]) + (Math.abs(p[2] - mark[i][2]) * bodies[i].size) / 2));
      mark = now; marked = elapsed;
      const dying = travelled < 0.5 || (travelled < 4 && travelled <= last * 1.05);
      last = travelled;
      return !dying && elapsed < 15;
    }
    return { step, STEP, get elapsed() { return elapsed; } };
  }

  Object.assign(Mag, { canMove, isFree, hasField, interactions, startMotion, overlap, solids, FRICTION });
})(typeof globalThis !== 'undefined' ? globalThis : window);
