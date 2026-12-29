/*
 * draw.js - turns the scene into pixels. No physics decisions in here.
 * Each item has a back layer (under the field lines) and a front layer (over them).
 */
(function (root) {
  'use strict';
  const Mag = root.Mag;
  const TAU = Math.PI * 2;

  const C = {
    mat: '#10493f', gridMinor: 'rgba(255,255,255,0.045)', gridMajor: 'rgba(255,255,255,0.12)',
    line: '#f1f4e4', filing: '#dfe8e2',
    north: '#d8343a', south: '#2f6fd0', ink: '#0b2621', white: '#ffffff',
    copper: '#e0a061', copperDark: '#8c5427', steel: '#9aa7ad', steelDark: '#66747b',
    accent: '#ffd23f',
  };
  const LABEL_FONT = '"Bahnschrift","DIN Alternate","Avenir Next","Segoe UI",sans-serif';

  function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, r);
  }

  /** Text that stays upright however the item is turned. */
  function upright(ctx, it, text, x, y, size, color) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(-it.rot);
    ctx.font = `700 ${size}px ${LABEL_FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    if (!color) {
      ctx.lineWidth = size * 0.22; ctx.lineJoin = 'round';
      ctx.strokeStyle = 'rgba(11,38,33,0.55)';
      ctx.strokeText(text, 0, size * 0.06);
    }
    ctx.fillStyle = color || C.white;
    ctx.fillText(text, 0, size * 0.06);
    ctx.restore();
  }

  function poleBadge(ctx, it, pole, x, y) {
    ctx.beginPath();
    ctx.arc(x, y, 12, 0, TAU);
    ctx.fillStyle = pole === 'N' ? C.north : C.south;
    ctx.fill();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = C.white;
    ctx.stroke();
    upright(ctx, it, pole, x, y, 15);
  }

  const plus = (it) => (it.flip ? 'S' : 'N');
  const minus = (it) => (it.flip ? 'N' : 'S');
  const poleColor = (p) => (p === 'N' ? C.north : C.south);
  const live = (it) => it.on && it.current > 0;

  /* ----- coils ----- */
  function coilStrand(ctx, x1, y1, x2, y2, bulge) {
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.quadraticCurveTo((x1 + x2) / 2 + bulge, (y1 + y2) / 2, x2, y2);
    ctx.lineWidth = 6.5; ctx.strokeStyle = C.copperDark; ctx.stroke();
  }
  function coilTurns(it) {
    const p = it.length / it.turns, out = [];
    for (let i = 0; i < it.turns; i++) out.push(-it.length / 2 + (i + 0.25) * p);
    return { p, xs: out };
  }
  function coilBack(ctx, it) {
    const R = Mag.COIL_R, { p, xs } = coilTurns(it);
    ctx.lineCap = 'round';
    ctx.globalAlpha = 0.75;
    for (const x of xs) coilStrand(ctx, x + p / 2, R, x + p, -R, 7);
    ctx.globalAlpha = 1;
  }
  function coilFront(ctx, it, env) {
    const R = Mag.COIL_R, { p, xs } = coilTurns(it);
    ctx.lineCap = 'round';
    for (const x of xs) {
      coilStrand(ctx, x, -R, x + p / 2, R, -7);
      ctx.lineWidth = 3.5; ctx.strokeStyle = C.copper; ctx.stroke();
    }
    if (!live(it)) return;
    // Dots show current crossing the front of each turn.
    const phase = (env.time * (0.15 + it.current * 0.07)) % 1;
    ctx.fillStyle = C.white;
    for (const x of xs) {
      for (const off of [0, 0.5]) {
        let t = (phase + off) % 1;
        if (it.flip) t = 1 - t;
        const u = 1 - t, mx = x + p / 4 - 7;
        ctx.beginPath();
        ctx.arc(u * u * x + 2 * u * t * mx + t * t * (x + p / 2), -R + 2 * R * t, 2.3, 0, TAU);
        ctx.fill();
      }
    }
  }
  function coilPoles(ctx, it, x) {
    if (!live(it)) return;
    poleBadge(ctx, it, plus(it), x, 0);
    poleBadge(ctx, it, minus(it), -x, 0);
  }

  /** Cross-section of a wire: dot = out of the page, cross = into it. */
  function wireEnd(ctx, x, y, r, out, on) {
    ctx.beginPath();
    ctx.arc(x, y, r, 0, TAU);
    ctx.fillStyle = C.copper; ctx.fill();
    ctx.lineWidth = 2; ctx.strokeStyle = C.copperDark; ctx.stroke();
    if (!on) return;
    ctx.fillStyle = ctx.strokeStyle = C.ink;
    if (out) {
      ctx.beginPath(); ctx.arc(x, y, r * 0.32, 0, TAU); ctx.fill();
    } else {
      const d = r * 0.5;
      ctx.lineWidth = r * 0.24; ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(x - d, y - d); ctx.lineTo(x + d, y + d);
      ctx.moveTo(x + d, y - d); ctx.lineTo(x - d, y + d);
      ctx.stroke();
    }
  }

  function shoePath(ctx, part) {
    const { leg, back, mid, half } = Mag.SHOE, ro = mid + half, ri = mid - half;
    ctx.beginPath();
    if (part === 'top') {
      ctx.moveTo(leg, -ro); ctx.lineTo(back, -ro);
      ctx.arc(back, 0, ro, -Math.PI / 2, -Math.PI, true);
      ctx.lineTo(back - ri, 0);
      ctx.arc(back, 0, ri, -Math.PI, -Math.PI / 2, false);
      ctx.lineTo(leg, -ri);
    } else {
      ctx.moveTo(leg, ro); ctx.lineTo(back, ro);
      ctx.arc(back, 0, ro, Math.PI / 2, Math.PI, false);
      ctx.lineTo(back - ri, 0);
      ctx.arc(back, 0, ri, Math.PI, Math.PI / 2, true);
      ctx.lineTo(leg, ri);
    }
    ctx.closePath();
  }

  function ironBlock(ctx, w, h) {
    roundRect(ctx, -w / 2, -h / 2, w, h, 3);
    ctx.fillStyle = C.steelDark; ctx.fill();
    ctx.lineWidth = 2; ctx.strokeStyle = C.steel; ctx.stroke();
  }

  /**
   * Magnetic domains: tiny regions that each act like a small magnet. They point
   * every way until a field lines them up. aligned(x, y) gives [angle, 0..1].
   */
  function domains(ctx, w, h, aligned) {
    const nx = Math.round(w / 20), ny = Math.max(1, Math.floor(h / 19));
    ctx.fillStyle = 'rgba(11,38,33,0.85)';
    ctx.beginPath();
    for (let j = 0; j < ny; j++) {
      for (let i = 0; i < nx; i++) {
        const x = -w / 2 + ((i + 0.5) * w) / nx, y = -h / 2 + ((j + 0.5) * h) / ny;
        // Golden-angle steps look random but always cancel out overall.
        const loose = (j * nx + i) * 2.39996;
        const [a, k] = aligned(x, y);
        const turn = Math.atan2(Math.sin(loose - a), Math.cos(loose - a));
        const d = a + turn * (1 - k), c = Math.cos(d), s = Math.sin(d);
        const P = (u, v, move) => ctx[move ? 'moveTo' : 'lineTo'](x + u * c - v * s, y + u * s + v * c);
        P(7.5, 0, true); P(1, -4.5); P(1, -1.4); P(-7, -1.4); P(-7, 1.4); P(1, 1.4); P(1, 4.5);
        ctx.closePath();
      }
    }
    ctx.fill();
  }

  function materialBlock(ctx, it) {
    const m = Mag.TYPES[it.type].material, w = it.length, h = 40;
    roundRect(ctx, -w / 2, -h / 2, w, h, 3);
    ctx.fillStyle = it.mystery ? '#3f4a63' : m.color; ctx.fill();
    ctx.lineWidth = 2; ctx.strokeStyle = it.mystery ? '#8f9cba' : m.edge; ctx.stroke();
    if (it.mystery) return;
    if (it.type === 'wood') {
      ctx.lineWidth = 1.2; ctx.strokeStyle = 'rgba(80,45,15,0.4)';
      ctx.beginPath();
      for (const y of [-12, -4, 5, 13]) {
        ctx.moveTo(-w / 2 + 3, y);
        ctx.bezierCurveTo(-w / 6, y - 5, w / 6, y + 5, w / 2 - 3, y);
      }
      ctx.stroke();
    }
  }

  const BACK = {
    bar(ctx, it) {
      const w = it.length, h = 46;
      ctx.save();
      roundRect(ctx, -w / 2, -h / 2, w, h, 4);
      ctx.clip();
      ctx.fillStyle = poleColor(minus(it)); ctx.fillRect(-w / 2, -h / 2, w / 2, h);
      ctx.fillStyle = poleColor(plus(it)); ctx.fillRect(0, -h / 2, w / 2, h);
      ctx.restore();
    },
    horseshoe(ctx, it) {
      shoePath(ctx, 'top'); ctx.fillStyle = poleColor(plus(it)); ctx.fill();
      shoePath(ctx, 'bottom'); ctx.fillStyle = poleColor(minus(it)); ctx.fill();
    },
    earth(ctx, it) {
      ctx.beginPath(); ctx.arc(0, 0, 92, 0, TAU);
      ctx.fillStyle = '#1d6f9c'; ctx.fill();
      ctx.lineWidth = 2; ctx.strokeStyle = '#8fd0ec'; ctx.stroke();
      ctx.save(); ctx.clip();
      ctx.lineWidth = 1; ctx.strokeStyle = 'rgba(255,255,255,0.28)';
      ctx.beginPath();
      for (const s of [-0.6, -0.3, 0, 0.3, 0.6]) { ctx.moveTo(s * 92, -92); ctx.lineTo(s * 92, 92); }
      ctx.stroke();
      for (const s of [0.35, 0.72]) { ctx.beginPath(); ctx.ellipse(0, 0, 92, 92 * s, 0, 0, TAU); ctx.stroke(); }
      ctx.restore();
      ctx.globalAlpha = 0.9;
      ctx.fillStyle = poleColor(minus(it)); ctx.fillRect(-58, -13, 58, 26);
      ctx.fillStyle = poleColor(plus(it)); ctx.fillRect(0, -13, 58, 26);
      ctx.globalAlpha = 1;
    },
    wire() {},
    loop(ctx) {
      ctx.beginPath(); ctx.ellipse(0, 0, 18, Mag.LOOP_R, 0, -Math.PI / 2, Math.PI / 2);
      ctx.globalAlpha = 0.75; ctx.lineWidth = 6; ctx.strokeStyle = C.copperDark; ctx.stroke(); ctx.globalAlpha = 1;
    },
    solenoid: coilBack,
    electromagnet(ctx, it) {
      coilBack(ctx, it);
      ironBlock(ctx, it.length + 40, 48);
    },
    compass() {},
    meter() {},
  };

  const FRONT = {
    bar(ctx, it, env) {
      if (env.domains) domains(ctx, it.length, 46, () => [it.flip ? Math.PI : 0, 1]);
      const d = it.length / 2 - Math.min(24, it.length / 4);
      upright(ctx, it, plus(it), d, 0, 28);
      upright(ctx, it, minus(it), -d, 0, 28);
    },
    horseshoe(ctx, it) {
      upright(ctx, it, plus(it), Mag.SHOE.leg - 18, -Mag.SHOE.mid, 24);
      upright(ctx, it, minus(it), Mag.SHOE.leg - 18, Mag.SHOE.mid, 24);
    },
    earth(ctx, it) {
      upright(ctx, it, plus(it), 42, 0, 18);
      upright(ctx, it, minus(it), -42, 0, 18);
      upright(ctx, it, 'Arctic', -76, 0, 13);
      upright(ctx, it, 'Antarctic', 77, 0, 13);
    },
    wire(ctx, it) { wireEnd(ctx, 0, 0, 13, it.flip, live(it)); },
    loop(ctx, it, env) {
      const R = Mag.LOOP_R;
      ctx.beginPath(); ctx.ellipse(0, 0, 18, R, 0, Math.PI / 2, Math.PI * 1.5);
      ctx.lineWidth = 7; ctx.strokeStyle = C.copperDark; ctx.stroke();
      ctx.lineWidth = 4; ctx.strokeStyle = C.copper; ctx.stroke();
      if (live(it)) {
        const phase = (env.time * (0.1 + it.current * 0.03)) % 1;
        ctx.fillStyle = C.white;
        for (let n = 0; n < 4; n++) {
          let t = (phase + n / 4) % 1;
          if (it.flip) t = 1 - t;
          const a = Math.PI * 1.5 - t * Math.PI;
          ctx.beginPath(); ctx.arc(18 * Math.cos(a), R * Math.sin(a), 2.3, 0, TAU); ctx.fill();
        }
      }
      wireEnd(ctx, 0, -R, 10, !it.flip, live(it));
      wireEnd(ctx, 0, R, 10, it.flip, live(it));
      if (live(it)) { poleBadge(ctx, it, plus(it), 36, 0); poleBadge(ctx, it, minus(it), -36, 0); }
    },
    solenoid(ctx, it, env) { coilFront(ctx, it, env); coilPoles(ctx, it, it.length / 2 + 18); },
    electromagnet(ctx, it, env) { coilFront(ctx, it, env); coilPoles(ctx, it, it.length / 2 + 34); },
    compass(ctx, it, env) {
      ctx.beginPath(); ctx.arc(0, 0, 22, 0, TAU);
      ctx.fillStyle = '#f7f8f5'; ctx.fill();
      ctx.lineWidth = 3; ctx.strokeStyle = '#c9a43a'; ctx.stroke();
      ctx.save();
      ctx.rotate(env.needle(it));
      ctx.beginPath(); ctx.moveTo(18, 0); ctx.lineTo(0, -5); ctx.lineTo(0, 5); ctx.closePath();
      ctx.fillStyle = C.north; ctx.fill();
      ctx.beginPath(); ctx.moveTo(-18, 0); ctx.lineTo(0, -5); ctx.lineTo(0, 5); ctx.closePath();
      ctx.fillStyle = '#8b979c'; ctx.fill();
      ctx.beginPath(); ctx.arc(0, 0, 2, 0, TAU); ctx.fillStyle = C.ink; ctx.fill();
      ctx.restore();
    },
    meter(ctx, it, env) {
      const b = env.reading(it);
      ctx.lineWidth = 2; ctx.strokeStyle = C.accent;
      ctx.beginPath(); ctx.arc(0, 0, 9, 0, TAU);
      ctx.moveTo(-16, 0); ctx.lineTo(-4, 0); ctx.moveTo(4, 0); ctx.lineTo(16, 0);
      ctx.moveTo(0, -16); ctx.lineTo(0, -4); ctx.moveTo(0, 4); ctx.lineTo(0, 16);
      ctx.stroke();
      roundRect(ctx, -31, 18, 62, 25, 4);
      ctx.fillStyle = C.ink; ctx.fill(); ctx.lineWidth = 1.5; ctx.stroke();
      upright(ctx, it, b === null ? 'Meter' : (b * 100).toFixed(1), 0, 31, 15, C.accent);
    },
  };

  function materialDomains(ctx, it, env) {
    const m = Mag.TYPES[it.type].material, w = it.length, h = 40;
    const cos = Math.cos(it.rot), sin = Math.sin(it.rot);
    domains(ctx, w, h, (x, y) => {
      const b = env.field(it.x + x * cos - y * sin, it.y + x * sin + y * cos);
      // Inside the block, how far it is magnetised is B x chi / (1 + chi).
      const M = (Math.hypot(b[0], b[1]) * m.chi) / (1 + m.chi);
      return [Math.atan2(b[1], b[0]) - it.rot, M / (M + 0.06)];
    });
  }

  function materialLabel(ctx, it, env) {
    if (it.mystery) { upright(ctx, it, it.mystery, 0, 0, 22); return; }
    const m = Mag.TYPES[it.type].material;
    // With domains showing, the name moves below so the arrows stay clear.
    if (env.domains && m.chi) {
      materialDomains(ctx, it, env);
      const c = Math.cos(it.rot), s = Math.sin(it.rot);
      const d = Math.abs(s) * (it.length / 2) + Math.abs(c) * 20 + 14;
      upright(ctx, it, m.name, d * s, d * c, 15);
    } else upright(ctx, it, m.name, 0, 0, 16, C.ink);
  }
  for (const key of Object.keys(Mag.MATERIALS)) {
    BACK[key] = materialBlock;
    FRONT[key] = materialLabel;
  }

  function drawItem(ctx, it, layer, env) {
    ctx.save();
    ctx.translate(it.x, it.y);
    ctx.rotate(it.rot);
    (layer === 'back' ? BACK : FRONT)[it.type](ctx, it, env);
    ctx.restore();
  }

  /* ----- field layers ----- */
  function drawMat(ctx, v) {
    ctx.fillStyle = C.mat;
    ctx.fillRect(v.x0, v.y0, v.x1 - v.x0, v.y1 - v.y0);
    for (const [gap, color] of [[20, C.gridMinor], [100, C.gridMajor]]) {
      ctx.beginPath();
      for (let x = Math.ceil(v.x0 / gap) * gap; x < v.x1; x += gap) { ctx.moveTo(x, v.y0); ctx.lineTo(x, v.y1); }
      for (let y = Math.ceil(v.y0 / gap) * gap; y < v.y1; y += gap) { ctx.moveTo(v.x0, y); ctx.lineTo(v.x1, y); }
      ctx.lineWidth = 1; ctx.strokeStyle = color; ctx.stroke();
    }
  }

  /** Glow showing |B|: transparent where weak, orange then yellow where strong. */
  function strengthImage(f) {
    const w = f.nx - 1, h = f.ny - 1;
    const cv = document.createElement('canvas');
    cv.width = w; cv.height = h;
    const cx = cv.getContext('2d'), img = cx.createImageData(w, h);
    for (let j = 0; j < h; j++) {
      for (let i = 0; i < w; i++) {
        const n = j * f.nx + i, A = f.A;
        const gx = (A[n + 1] - A[n] + A[n + f.nx + 1] - A[n + f.nx]) / (2 * f.step);
        const gy = (A[n + f.nx] - A[n] + A[n + f.nx + 1] - A[n + 1]) / (2 * f.step);
        const t = Math.min(1, Math.sqrt(Math.hypot(gx, gy) / 0.6));
        const o = 4 * (j * w + i);
        img.data[o] = 214 + 41 * t;
        img.data[o + 1] = 70 + 130 * t * t;
        img.data[o + 2] = 40 + 20 * t;
        img.data[o + 3] = 235 * Math.pow(t, 1.3);
      }
    }
    cx.putImageData(img, 0, 0);
    return cv;
  }

  /** Iron filings: fixed random spots, each lined up with the field there. */
  function filingPaths(f) {
    const paths = [0.18, 0.4, 0.65, 0.95].map((alpha) => ({ alpha, path: new Path2D() }));
    const gap = 11;
    const rnd = (a, b) => { const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return s - Math.floor(s); };
    const xEnd = f.x0 + (f.nx - 1) * f.step, yEnd = f.y0 + (f.ny - 1) * f.step;
    for (let gy = Math.ceil(f.y0 / gap); gy * gap < yEnd; gy++) {
      for (let gx = Math.ceil(f.x0 / gap); gx * gap < xEnd; gx++) {
        const x = (gx + rnd(gx, gy)) * gap, y = (gy + rnd(gy + 57, gx)) * gap;
        const u = (x - f.x0) / f.step, w = (y - f.y0) / f.step;
        const i = Math.floor(u), j = Math.floor(w);
        if (i < 0 || j < 0 || i >= f.nx - 1 || j >= f.ny - 1) continue;
        const n = j * f.nx + i, A = f.A, s = u - i, t = w - j;
        const ax = ((A[n + 1] - A[n]) * (1 - t) + (A[n + f.nx + 1] - A[n + f.nx]) * t) / f.step;
        const ay = ((A[n + f.nx] - A[n]) * (1 - s) + (A[n + f.nx + 1] - A[n + 1]) * s) / f.step;
        const b = Math.hypot(ax, ay);
        if (b < 1e-5) continue;
        const k = b / (b + 0.06), half = 2 + 4 * k;
        const dx = (ay / b) * half, dy = (-ax / b) * half;
        const p = paths[Math.min(3, Math.floor(k * 4))].path;
        p.moveTo(x - dx, y - dy); p.lineTo(x + dx, y + dy);
      }
    }
    return paths;
  }

  /** Smooth paths plus running length, so arrowheads can be spaced evenly. */
  function prepareLines(raw) {
    const out = [];
    for (let { pts, closed } of raw) {
      if (closed) {
        // Start loops at their highest point so arrows stay put while dragging.
        let top = 0;
        pts.forEach((p, i) => { if (p[1] < pts[top][1]) top = i; });
        pts = pts.slice(top).concat(pts.slice(0, top), [pts[top]]);
      }
      const cum = [0];
      for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
      const len = cum[cum.length - 1];
      if (len < 14) continue;
      const path = new Path2D();
      path.moveTo(pts[0][0], pts[0][1]);
      for (let i = 1; i < pts.length - 1; i++) {
        path.quadraticCurveTo(pts[i][0], pts[i][1], (pts[i][0] + pts[i + 1][0]) / 2, (pts[i][1] + pts[i + 1][1]) / 2);
      }
      const e = pts[pts.length - 1];
      path.lineTo(e[0], e[1]);
      out.push({ pts, cum, len, closed, path });
    }
    return out;
  }

  function drawArrows(ctx, lines, offset) {
    // Where lines are tightly packed, skip arrowheads that would pile up.
    const taken = [];
    const crowded = (x, y) => taken.some((p) => Math.abs(p[0] - x) < 15 && Math.abs(p[1] - y) < 15);
    ctx.fillStyle = C.line;
    ctx.beginPath();
    for (const l of lines) {
      if (l.len < 50) continue;
      const count = Math.max(1, Math.round(l.len / 150)), gap = l.len / count;
      const phase = (l.closed ? 0 : gap / 2) + (offset % gap);
      let i = 1;
      for (let n = 0; n < count; n++) {
        const d = (phase + n * gap) % l.len;
        if (d < l.cum[i - 1]) i = 1;
        while (i < l.cum.length - 1 && l.cum[i] < d) i++;
        const a = l.pts[Math.max(0, i - 2)], b = l.pts[Math.min(l.pts.length - 1, i + 1)];
        const p = l.pts[i - 1], q = l.pts[i];
        const t = (d - l.cum[i - 1]) / (l.cum[i] - l.cum[i - 1] || 1);
        const x = p[0] + (q[0] - p[0]) * t, y = p[1] + (q[1] - p[1]) * t;
        if (!offset) {
          if (crowded(x, y)) continue;
          taken.push([x, y]);
        }
        const m = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
        const ux = (b[0] - a[0]) / m, uy = (b[1] - a[1]) / m;
        ctx.moveTo(x + ux * 6, y + uy * 6);
        ctx.lineTo(x - ux * 5 - uy * 4.6, y - uy * 5 + ux * 4.6);
        ctx.lineTo(x - ux * 5 + uy * 4.6, y - uy * 5 - ux * 4.6);
        ctx.closePath();
      }
    }
    ctx.fill();
  }

  function drawForce(ctx, it, f) {
    const m = Math.hypot(f[0], f[1]);
    if (m < 0.02) return;
    const len = Math.min(130, 26 + 24 * Math.sqrt(m));
    ctx.save();
    ctx.translate(it.x, it.y);
    ctx.rotate(Math.atan2(f[1], f[0]));
    ctx.beginPath();
    ctx.moveTo(0, -4); ctx.lineTo(len - 17, -4); ctx.lineTo(len - 17, -12);
    ctx.lineTo(len, 0);
    ctx.lineTo(len - 17, 12); ctx.lineTo(len - 17, 4); ctx.lineTo(0, 4);
    ctx.closePath();
    ctx.lineJoin = 'round'; ctx.lineWidth = 3;
    ctx.strokeStyle = C.ink; ctx.stroke();
    ctx.fillStyle = C.accent; ctx.fill();
    ctx.restore();
  }

  /** A screw head marks anything held in place. */
  function drawHeld(ctx, it) {
    const s = Mag.TYPES[it.type].size(it), y = s.r ? s.r + 9 : s.h / 2 - 9;
    ctx.save();
    ctx.translate(it.x, it.y);
    ctx.rotate(it.rot);
    ctx.beginPath(); ctx.arc(0, y, 7, 0, TAU);
    ctx.fillStyle = '#e8ecea'; ctx.fill();
    ctx.lineWidth = 1.5; ctx.strokeStyle = C.ink; ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(-3.5, y); ctx.lineTo(3.5, y); ctx.moveTo(0, y - 3.5); ctx.lineTo(0, y + 3.5);
    ctx.lineWidth = 2; ctx.stroke();
    ctx.restore();
  }

  /** Where the rotate handle sits, in the item's own coordinates. */
  function handleOffset(it) {
    const s = Mag.TYPES[it.type].size(it);
    return -((s.r || s.h / 2) + 30);
  }

  function drawSelection(ctx, it) {
    const def = Mag.TYPES[it.type], s = def.size(it);
    ctx.save();
    ctx.translate(it.x, it.y);
    ctx.rotate(it.rot);
    ctx.lineWidth = 1.5; ctx.strokeStyle = C.accent;
    ctx.setLineDash([5, 4]);
    if (s.r) { ctx.beginPath(); ctx.arc(0, 0, s.r + 7, 0, TAU); } else roundRect(ctx, -s.w / 2 - 7, -s.h / 2 - 7, s.w + 14, s.h + 14, 6);
    ctx.stroke();
    ctx.setLineDash([]);
    if (!def.noRotate) {
      const y = handleOffset(it);
      ctx.beginPath(); ctx.moveTo(0, y + 9); ctx.lineTo(0, y + 23); ctx.stroke();
      ctx.beginPath(); ctx.arc(0, y, 10, 0, TAU);
      ctx.fillStyle = C.accent; ctx.fill();
      ctx.beginPath(); ctx.arc(0, y, 4.5, -2.4, 1.6);
      ctx.strokeStyle = C.ink; ctx.lineWidth = 2; ctx.stroke();
    }
    ctx.restore();
  }

  function render(ctx, s) {
    const { view, field, show, items, env } = s;
    ctx.setTransform(view.dpr * view.scale, 0, 0, view.dpr * view.scale, (view.dpr * view.w) / 2, (view.dpr * view.h) / 2);
    drawMat(ctx, view);
    if (show.strength && field.strength) {
      ctx.imageSmoothingEnabled = true;
      ctx.drawImage(field.strength, field.x0, field.y0, (field.nx - 1) * field.step, (field.ny - 1) * field.step);
    }
    if (show.filings && field.filings) {
      ctx.strokeStyle = C.filing; ctx.lineWidth = 1.3; ctx.lineCap = 'round';
      for (const b of field.filings) { ctx.globalAlpha = b.alpha; ctx.stroke(b.path); }
      ctx.globalAlpha = 1;
    }
    for (const it of items) drawItem(ctx, it, 'back', env);
    if (show.lines && field.lines) {
      ctx.strokeStyle = C.line; ctx.lineWidth = 1.5; ctx.lineJoin = 'round';
      ctx.globalAlpha = 0.8;
      for (const l of field.lines) ctx.stroke(l.path);
      ctx.globalAlpha = 1;
      drawArrows(ctx, field.lines, show.motion ? env.time * 40 : 0);
    }
    for (const it of items) drawItem(ctx, it, 'front', env);
    if (show.forces) for (const it of items) { const f = s.forces.get(it.id); if (f) drawForce(ctx, it, f); }
    for (const it of items) if (it.held) drawHeld(ctx, it);
    const sel = items.find((it) => it.id === s.selected);
    if (sel) drawSelection(ctx, sel);
  }

  /** Small picture for a menu button. */
  function icon(canvas, type) {
    const dpr = Math.max(2, root.devicePixelRatio || 1), w = 76, h = 46;
    canvas.width = w * dpr; canvas.height = h * dpr;
    const ctx = canvas.getContext('2d');
    const it = Mag.create(type, 0, 0, { rot: 0 });
    const s = Mag.TYPES[type].size(it), bw = s.r ? s.r * 2 : s.w, bh = s.r ? s.r * 2 : s.h;
    const extra = type === 'solenoid' || type === 'loop' ? 50 : 8;
    const k = Math.min(w / (bw + extra), h / (bh + 8), 1.15);
    ctx.setTransform(dpr * k, 0, 0, dpr * k, (dpr * w) / 2, (dpr * h) / 2 - (type === 'meter' ? 12 * dpr : 0));
    const env = { time: 0, needle: () => -0.7, reading: () => null };
    drawItem(ctx, it, 'back', env);
    drawItem(ctx, it, 'front', env);
  }

  Object.assign(Mag, { render, icon, strengthImage, filingPaths, prepareLines, handleOffset });
})(typeof globalThis !== 'undefined' ? globalThis : window);
