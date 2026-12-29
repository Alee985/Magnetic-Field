/*
 * physics.js - the magnetic field engine. No drawing code in here.
 *
 * The lab shows a flat slice through the apparatus. In a flat slice every
 * magnetic object can be described by the currents that cross the page:
 *   - a wire is one current,
 *   - a coil is two rows of current,
 *   - a permanent magnet behaves as if current runs around its surface.
 *
 * Each current adds to a single number at each point, the vector potential A.
 * Field lines are simply the contour lines of A, so they always form proper
 * closed loops and bunch together exactly where the field is strong.
 *
 * Axes: x right, y DOWN (like the canvas), z INTO the page.
 * Positive current therefore flows into the page (drawn as a cross).
 *   Bx = dA/dy,  By = -dA/dx
 */
(function (root) {
  'use strict';
  const Mag = (root.Mag = root.Mag || {});
  const TAU = Math.PI * 2;

  /** A straight sheet of current, seen edge-on. k = current per unit length. */
  function sheet(x1, y1, x2, y2, k) {
    const dx = x2 - x1, dy = y2 - y1;
    const len = Math.hypot(dx, dy) || 1e-9;
    return { cx: (x1 + x2) / 2, cy: (y1 + y2) / 2, ux: dx / len, uy: dy / len, a: len / 2, k };
  }

  /** A round wire crossing the page, carrying total current i. */
  function wire(x, y, i, r) {
    return { x, y, i, r: r || 8 };
  }

  const emptySources = () => ({ sheets: [], wires: [] });

  function mergeSources(list) {
    const out = emptySources();
    for (const s of list) {
      out.sheets.push(...s.sheets);
      out.wires.push(...s.wires);
    }
    return out;
  }

  /** Integral of ln(distance) along a sheet, used for its potential. */
  function logIntegral(u, y) {
    const r2 = u * u + y * y + 1e-12;
    return 0.5 * u * Math.log(r2) - u + (y === 0 ? 0 : y * Math.atan(u / y));
  }

  /** Vector potential A on a regular grid (the hot loop of the whole app). */
  function potentialGrid(src, x0, y0, step, nx, ny, out) {
    out.fill(0);
    for (const s of src.sheets) {
      if (s.k === 0) continue;
      const { cx, cy, ux, uy, a } = s;
      const kk = -s.k / TAU;
      const q = kk * 2 * a;
      const far2 = 36 * a * a;
      const corr = (a * a) / 6;
      let n = 0;
      for (let j = 0; j < ny; j++) {
        const dy = y0 + j * step - cy;
        for (let i = 0; i < nx; i++, n++) {
          const dx = x0 + i * step - cx;
          const lx = dx * ux + dy * uy;
          const ly = dy * ux - dx * uy;
          const r2 = lx * lx + ly * ly;
          if (r2 > far2) {
            // Far away a sheet looks like a single wire plus a small correction.
            out[n] += q * (0.5 * Math.log(r2) + (corr * (ly * ly - lx * lx)) / (r2 * r2));
          } else {
            out[n] += kk * (logIntegral(lx + a, ly) - logIntegral(lx - a, ly));
          }
        }
      }
    }
    for (const w of src.wires) {
      if (w.i === 0) continue;
      const q = -w.i / TAU, R2 = w.r * w.r, lnR = 0.5 * Math.log(R2);
      let n = 0;
      for (let j = 0; j < ny; j++) {
        const dy = y0 + j * step - w.y;
        for (let i = 0; i < nx; i++, n++) {
          const dx = x0 + i * step - w.x;
          const r2 = dx * dx + dy * dy;
          out[n] += q * (r2 > R2 ? 0.5 * Math.log(r2) : lnR + 0.5 * (r2 / R2 - 1));
        }
      }
    }
    return out;
  }

  /** Exact field [Bx, By] at one point. */
  function fieldAt(src, x, y) {
    let ax = 0, ay = 0; // gradient of A
    for (const s of src.sheets) {
      if (s.k === 0) continue;
      const dx = x - s.cx, dy = y - s.cy;
      const lx = dx * s.ux + dy * s.uy;
      const ly = dy * s.ux - dx * s.uy || 1e-9;
      const u1 = lx + s.a, u2 = lx - s.a, y2 = ly * ly;
      const kk = -s.k / TAU;
      const gl = kk * 0.5 * Math.log((u1 * u1 + y2) / (u2 * u2 + y2));
      const gn = kk * (Math.atan(u1 / ly) - Math.atan(u2 / ly));
      ax += gl * s.ux - gn * s.uy;
      ay += gl * s.uy + gn * s.ux;
    }
    for (const w of src.wires) {
      const dx = x - w.x, dy = y - w.y;
      const r2 = Math.max(dx * dx + dy * dy, w.r * w.r);
      const g = -w.i / (TAU * r2);
      ax += g * dx;
      ay += g * dy;
    }
    return [ay, -ax];
  }

  /**
   * Force on an object's currents from everyone else's field.
   * Force on a current I (into the page) is I * (-By, Bx).
   */
  function forceOn(own, others) {
    let fx = 0, fy = 0;
    const N = 6;
    for (const s of own.sheets) {
      if (s.k === 0) continue;
      const dI = (s.k * 2 * s.a) / N;
      for (let n = 0; n < N; n++) {
        const t = ((n + 0.5) / N) * 2 - 1;
        const b = fieldAt(others, s.cx + s.ux * s.a * t, s.cy + s.uy * s.a * t);
        fx -= dI * b[1];
        fy += dI * b[0];
      }
    }
    for (const w of own.wires) {
      const b = fieldAt(others, w.x, w.y);
      fx -= w.i * b[1];
      fy += w.i * b[0];
    }
    return [fx, fy];
  }

  /* ---------- Soft iron ----------
   * Iron has no field of its own; nearby fields magnetise it. We split it into
   * small cells and solve for how strongly each one ends up magnetised,
   * including the effect the cells have on each other.
   */
  function cellSheets(px, py, cos, sin, w, h, mx, my) {
    const P = (lx, ly) => [px + lx * cos - ly * sin, py + lx * sin + ly * cos];
    const [ax, ay] = P(-w / 2, -h / 2), [bx, by] = P(w / 2, -h / 2);
    const [cx, cy] = P(w / 2, h / 2), [dx, dy] = P(-w / 2, h / 2);
    const out = emptySources();
    if (mx) out.sheets.push(sheet(ax, ay, bx, by, -mx), sheet(dx, dy, cx, cy, mx));
    if (my) out.sheets.push(sheet(bx, by, cx, cy, -my), sheet(ax, ay, dx, dy, my));
    return out;
  }

  function solveLinear(A, b) {
    const n = b.length;
    for (let c = 0; c < n; c++) {
      let p = c;
      for (let r = c + 1; r < n; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r;
      [A[c], A[p]] = [A[p], A[c]];
      [b[c], b[p]] = [b[p], b[c]];
      const piv = A[c][c];
      if (Math.abs(piv) < 1e-12) continue;
      for (let r = c + 1; r < n; r++) {
        const f = A[r][c] / piv;
        if (f === 0) continue;
        for (let k = c; k < n; k++) A[r][k] -= f * A[c][k];
        b[r] -= f * b[c];
      }
    }
    for (let r = n - 1; r >= 0; r--) {
      let s = b[r];
      for (let k = r + 1; k < n; k++) s -= A[r][k] * b[k];
      b[r] = s / (A[r][r] || 1e-12);
    }
    return b;
  }

  /**
   * pieces: [{ x, y, rot, w, h, nx, ny, chi }] - rectangular iron blocks.
   * Returns one source set per piece.
   */
  function magnetiseIron(pieces, applied) {
    const cells = [];
    pieces.forEach((p, pi) => {
      const cos = Math.cos(p.rot), sin = Math.sin(p.rot);
      const cw = p.w / p.nx, ch = p.h / p.ny;
      for (let j = 0; j < p.ny; j++) {
        for (let i = 0; i < p.nx; i++) {
          const lx = -p.w / 2 + (i + 0.5) * cw, ly = -p.h / 2 + (j + 0.5) * ch;
          cells.push({
            pi, cos, sin, w: cw, h: ch, chi: p.chi,
            x: p.x + lx * cos - ly * sin, y: p.y + lx * sin + ly * cos,
          });
        }
      }
    });
    const n = cells.length;
    if (!n) return [];
    const A = Array.from({ length: 2 * n }, () => new Float64Array(2 * n));
    const b = new Float64Array(2 * n);
    for (let i = 0; i < n; i++) {
      const c = cells[i];
      const f = fieldAt(applied, c.x, c.y);
      b[2 * i] = f[0] * c.cos + f[1] * c.sin;
      b[2 * i + 1] = f[1] * c.cos - f[0] * c.sin;
    }
    for (let j = 0; j < n; j++) {
      const s = cells[j];
      for (let ax = 0; ax < 2; ax++) {
        const unit = cellSheets(s.x, s.y, s.cos, s.sin, s.w, s.h, ax ? 0 : 1, ax ? 1 : 0);
        for (let i = 0; i < n; i++) {
          const c = cells[i];
          const f = fieldAt(unit, c.x, c.y);
          A[2 * i][2 * j + ax] -= f[0] * c.cos + f[1] * c.sin;
          A[2 * i + 1][2 * j + ax] -= f[1] * c.cos - f[0] * c.sin;
        }
      }
    }
    for (let i = 0; i < n; i++) {
      A[2 * i][2 * i] += 1 + 1 / cells[i].chi;
      A[2 * i + 1][2 * i + 1] += 1 + 1 / cells[i].chi;
    }
    const M = solveLinear(A, b);

    // Turn magnetisation into surface currents, merging shared cell walls.
    let base = 0;
    return pieces.map((p) => {
      const cos = Math.cos(p.rot), sin = Math.sin(p.rot);
      const cw = p.w / p.nx, ch = p.h / p.ny;
      const m = (i, j, ax) =>
        i < 0 || j < 0 || i >= p.nx || j >= p.ny ? 0 : M[2 * (base + j * p.nx + i) + ax];
      const P = (lx, ly) => [p.x + lx * cos - ly * sin, p.y + lx * sin + ly * cos];
      const out = emptySources();
      for (let j = 0; j <= p.ny; j++) {
        for (let i = 0; i < p.nx; i++) {
          const y = -p.h / 2 + j * ch, x = -p.w / 2 + i * cw;
          out.sheets.push(sheet(...P(x, y), ...P(x + cw, y), m(i, j - 1, 0) - m(i, j, 0)));
        }
      }
      for (let i = 0; i <= p.nx; i++) {
        for (let j = 0; j < p.ny; j++) {
          const y = -p.h / 2 + j * ch, x = -p.w / 2 + i * cw;
          out.sheets.push(sheet(...P(x, y), ...P(x, y + ch), m(i, j, 1) - m(i - 1, j, 1)));
        }
      }
      base += p.nx * p.ny;
      return out;
    });
  }

  /* ---------- Field lines ----------
   * Contours of A by marching squares. Each little segment is drawn with the
   * higher A on its right, which makes every line run along B automatically.
   */
  function traceLines(A, nx, ny, x0, y0, step, dA) {
    const levels = new Map();
    // Levels sit halfway between multiples of dA. A symmetric setup has A = 0 exactly
    // on its axis and at its null points, where a line would look like a crossing.
    const eps = dA * 0.5;
    const ca = [0, 0, 0, 0], node = [0, 0, 0, 0];

    for (let j = 0; j < ny - 1; j++) {
      for (let i = 0; i < nx - 1; i++) {
        const n = j * nx + i;
        node[0] = n; node[1] = n + 1; node[2] = n + nx + 1; node[3] = n + nx;
        ca[0] = A[node[0]]; ca[1] = A[node[1]]; ca[2] = A[node[2]]; ca[3] = A[node[3]];
        const lo = Math.min(ca[0], ca[1], ca[2], ca[3]);
        const hi = Math.max(ca[0], ca[1], ca[2], ca[3]);
        const k0 = Math.ceil((lo - eps) / dA), k1 = Math.floor((hi - eps) / dA);
        if (k1 < k0 || k1 - k0 > 80) continue;
        const edge = [2 * n, 2 * (n + 1) + 1, 2 * (n + nx), 2 * n + 1];
        for (let k = k0; k <= k1; k++) {
          const L = k * dA + eps;
          const type = [0, 0, 0, 0]; // 1: high to low walking clockwise, -1: low to high
          let crossings = 0;
          for (let e = 0; e < 4; e++) {
            const p = ca[e] > L, q = ca[(e + 1) & 3] > L;
            if (p !== q) { type[e] = p ? 1 : -1; crossings++; }
          }
          if (!crossings) continue;
          let lev = levels.get(k);
          if (!lev) levels.set(k, (lev = { next: new Map(), pts: new Map(), ends: new Set() }));
          const centreHigh = (ca[0] + ca[1] + ca[2] + ca[3]) / 4 > L;
          for (let e = 0; e < 4; e++) {
            if (type[e] !== 1) continue;
            const dir = crossings === 4 && !centreHigh ? 3 : 1;
            let f = (e + dir) & 3;
            while (type[f] !== -1) f = (f + dir) & 3;
            for (const g of [e, f]) {
              if (lev.pts.has(edge[g])) continue;
              const h = (g + 1) & 3;
              const t = (L - ca[g]) / (ca[h] - ca[g]);
              const gx = g === 0 ? t : g === 1 ? 1 : g === 2 ? 1 - t : 0;
              const gy = g === 0 ? 0 : g === 1 ? t : g === 2 ? 1 : 1 - t;
              lev.pts.set(edge[g], [x0 + (i + gx) * step, y0 + (j + gy) * step]);
            }
            lev.next.set(edge[e], edge[f]);
            lev.ends.add(edge[f]);
          }
        }
      }
    }

    const lines = [];
    for (const lev of levels.values()) {
      const walk = (start) => {
        const pts = [];
        let e = start, closed = false;
        while (e !== undefined) {
          pts.push(lev.pts.get(e));
          const nx_ = lev.next.get(e);
          lev.next.delete(e);
          e = nx_;
          if (e === start) { closed = true; break; }
        }
        return { pts, closed };
      };
      for (const s of [...lev.next.keys()]) {
        if (!lev.ends.has(s) && lev.next.has(s)) lines.push(walk(s));
      }
      for (const s of [...lev.next.keys()]) {
        if (lev.next.has(s)) lines.push(walk(s));
      }
    }
    return lines;
  }

  Object.assign(Mag, {
    sheet, wire, emptySources, mergeSources, potentialGrid, fieldAt, forceOn, magnetiseIron, traceLines,
  });
})(typeof globalThis !== 'undefined' ? globalThis : window);
