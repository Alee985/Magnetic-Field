/*
 * app.js - state, dragging, controls and the redraw loop.
 */
(function () {
  'use strict';
  const Mag = globalThis.Mag;
  const { TYPES, EXPERIMENTS, nameOf, canMove, isFree } = Mag;
  const $ = (id) => document.getElementById(id);
  const SAVE_KEY = 'magnetism-lab-v1';
  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');

  const canvas = $('mat'), ctx = canvas.getContext('2d'), stage = $('stage');
  const DEFAULT_SHOW = { lines: true, filings: false, strength: false, forces: false, domains: false, motion: false, move: true };
  const state = {
    items: [], selected: null, show: { ...DEFAULT_SHOW }, density: 4, lesson: null,
  };
  const view = { w: 1, h: 1, dpr: 1, scale: 1, x0: 0, y0: 0, x1: 0, y1: 0 };
  let sources = { byId: new Map(), all: Mag.emptySources() };
  let forces = new Map();
  let field = {};
  const needles = new Map(); // compass id -> { a: angle, v: speed }

  /* ---------- Redraw loop ---------- */
  let frame = 0, last = 0, time = 0, fieldDirty = true, dragging = false;
  function refresh(dirty) {
    if (dirty) fieldDirty = true;
    if (!frame) frame = requestAnimationFrame(tick);
  }

  let dragStep = 10; // grid size while dragging; grows on slow computers
  function recompute() {
    const started = performance.now();
    sources = Mag.buildSources(state.items);
    forces = Mag.interactions(state.items, sources.byId);
    const busy = dragging || motion;
    const step = busy ? dragStep : 5; // coarser while moving, sharper at rest
    const x0 = view.x0 - 2 * step, y0 = view.y0 - 2 * step;
    const nx = Math.ceil((view.x1 - view.x0) / step) + 5, ny = Math.ceil((view.y1 - view.y0) / step) + 5;
    const A = Mag.potentialGrid(sources.all, x0, y0, step, nx, ny, new Float64Array(nx * ny));
    field = { A, x0, y0, step, nx, ny };
    if (state.show.lines) {
      const spacing = 5.5 / (0.5 + state.density * 0.5);
      field.lines = Mag.prepareLines(Mag.traceLines(A, nx, ny, x0, y0, step, spacing));
    }
    if (state.show.filings) field.filings = Mag.filingPaths(field);
    if (state.show.strength) field.strength = Mag.strengthImage(field);
    if (!busy) dragStep = 10;
    else if (performance.now() - started > 25) dragStep = Math.min(16, dragStep + 2);
  }

  /* ---------- Movement ---------- */
  let motion = null, owed = 0;
  /** Lets magnetism move everything that is free to move. */
  function letGo() {
    if (!state.show.move || !state.items.some(isFree)) return;
    motion = Mag.startMotion(state.items, view);
    owed = 0;
    refresh(true);
  }
  /** Ends movement. The resting place joins the last action, so one Undo reverses both. */
  function freeze() {
    if (!motion) return;
    motion = null;
    history[history.length - 1] = snapshot();
    save(); syncControls(); refresh(true);
  }
  function advance(dt) {
    owed = Math.min(owed + dt, 0.08);
    const instant = reduceMotion.matches, end = performance.now() + (instant ? 60 : 20);
    let going = true;
    while (going && (instant || owed >= motion.STEP) && performance.now() < end) {
      going = motion.step();
      owed -= motion.STEP;
    }
    fieldDirty = true;
    if (going) syncControls(); else freeze();
  }

  /** Swings compass needles towards the field. Returns true while any still move. */
  function swingNeedles(dt) {
    let moving = false;
    for (const it of state.items) {
      if (it.type !== 'compass') continue;
      const [bx, by] = Mag.fieldAt(sources.all, it.x, it.y);
      let n = needles.get(it.id);
      if (!n) needles.set(it.id, (n = { a: -Math.PI / 2, v: 0 }));
      if (Math.hypot(bx, by) < 5e-4) { n.v = 0; continue; }
      const target = Math.atan2(by, bx);
      const diff = Math.atan2(Math.sin(target - n.a), Math.cos(target - n.a));
      if (reduceMotion.matches || (Math.abs(diff) < 0.004 && Math.abs(n.v) < 0.02)) { n.a = target; n.v = 0; continue; }
      const steps = 4, h = dt / steps;
      for (let s = 0; s < steps; s++) {
        const d = Math.atan2(Math.sin(target - n.a), Math.cos(target - n.a));
        n.v += (130 * d - 13 * n.v) * h;
        n.a += n.v * h;
      }
      moving = true;
    }
    return moving;
  }

  const env = {
    time: 0,
    needle: (it) => (needles.get(it.id) || { a: -Math.PI / 2 }).a,
    field: (x, y) => Mag.fieldAt(sources.all, x, y),
    get domains() { return state.show.domains; },
    reading: (it) => Math.hypot(...Mag.fieldAt(sources.all, it.x, it.y)),
  };

  function tick(now) {
    frame = 0;
    const dt = Math.min(0.05, (now - last) / 1000 || 0.016);
    last = now;
    const still = reduceMotion.matches;
    if (!still) time += dt;
    env.time = time;
    if (motion) advance(dt);
    if (fieldDirty) { recompute(); fieldDirty = false; describeForce(); }
    const swinging = swingNeedles(dt);
    Mag.render(ctx, { view, field, show: state.show, items: state.items, selected: state.selected, forces, env });
    const flowing = state.items.some((it) => TYPES[it.type].current && it.on && it.current > 0);
    const arrows = state.show.motion && state.show.lines && state.items.length;
    if (motion || swinging || (!still && (flowing || arrows))) refresh();
  }

  function resize() {
    const r = stage.getBoundingClientRect();
    if (!r.width || !r.height) return;
    view.w = r.width; view.h = r.height;
    view.dpr = Math.min(2, devicePixelRatio || 1);
    view.scale = Math.max(0.35, Math.min(1.3, r.width / 960, r.height / 560));
    canvas.width = Math.round(view.w * view.dpr);
    canvas.height = Math.round(view.h * view.dpr);
    view.x1 = view.w / 2 / view.scale; view.x0 = -view.x1;
    view.y1 = view.h / 2 / view.scale; view.y0 = -view.y1;
    refresh(true);
  }
  new ResizeObserver(resize).observe(stage);

  /* ---------- History and saving ---------- */
  let history = [];
  const snapshot = () => JSON.stringify({ items: state.items, lesson: state.lesson });
  function commit() {
    motion = null; // any edit ends movement; the edit may start it again
    const s = snapshot();
    if (history[history.length - 1] !== s) history.push(s);
    if (history.length > 100) history.shift();
    save();
    syncChrome();
  }
  function save() {
    try {
      // Lessons are saved by title, so adding new ones later does not mix them up.
      const lesson = state.lesson === null ? null : EXPERIMENTS[state.lesson].title;
      localStorage.setItem(SAVE_KEY, JSON.stringify({ items: state.items, lesson, show: state.show, density: state.density }));
    } catch (e) { /* storage may be blocked; the lab still works */ }
  }
  function undo() {
    if (history.length < 2) return;
    motion = null;
    history.pop();
    const s = JSON.parse(history[history.length - 1]);
    state.items = s.items; state.lesson = s.lesson;
    if (!selectedItem()) state.selected = null;
    save();
    buildPanel(); syncChrome(); refresh(true);
  }

  /* ---------- Editing ---------- */
  const selectedItem = () => state.items.find((it) => it.id === state.selected);
  function select(id) {
    if (state.selected === id) return;
    state.selected = id;
    buildInspector();
    refresh();
  }
  function keepOnMat(it) {
    it.x = Math.max(view.x0 + 10, Math.min(view.x1 - 10, it.x));
    it.y = Math.max(view.y0 + 10, Math.min(view.y1 - 10, it.y));
  }
  function add(type, x, y, props) {
    freeze();
    const it = Mag.create(type, x, y, props);
    state.items.push(it);
    select(it.id);
    refresh(true);
    return it;
  }
  function remove(id) {
    const it = state.items.find((o) => o.id === id);
    if (!it) return;
    state.items = state.items.filter((o) => o !== it);
    if (state.selected === id) { state.selected = null; buildInspector(); }
    say(`${nameOf(it)} removed`);
    commit(); refresh(true);
    if (!TYPES[it.type].tool) letGo();
  }
  function duplicate(it) {
    const { id, ...rest } = it;
    const copy = add(it.type, it.x + 40, it.y + 60, { ...rest, x: it.x + 40, y: it.y + 60 });
    keepOnMat(copy);
    commit();
  }
  function cut(it) {
    const half = it.length / 2, d = half / 2 + 22;
    const cos = Math.cos(it.rot), sin = Math.sin(it.rot);
    const { id, ...rest } = it;
    state.items = state.items.filter((o) => o !== it);
    for (const s of [-1, 1]) {
      const x = it.x + s * d * cos, y = it.y + s * d * sin;
      keepOnMat(add('bar', x, y, { ...rest, x, y, length: half }));
    }
    say('The magnet is now two smaller magnets, each with its own north and south pole');
    commit();
  }
  const say = (t) => { $('live').textContent = t; };

  /* ---------- Pointer on the mat ---------- */
  function toWorld(e) {
    const r = canvas.getBoundingClientRect();
    return [(e.clientX - r.left - r.width / 2) / view.scale, (e.clientY - r.top - r.height / 2) / view.scale];
  }
  function itemAt(x, y) {
    // Small tools first so they can always be picked up off a magnet.
    const hit = state.items.filter((it) => Mag.hits(it, x, y, 5)).reverse();
    return hit.find((it) => TYPES[it.type].tool) || hit[0];
  }
  function onHandle(x, y) {
    const it = selectedItem();
    if (!it || TYPES[it.type].noRotate) return false;
    const o = Mag.handleOffset(it);
    return Math.hypot(x - (it.x - o * Math.sin(it.rot)), y - (it.y + o * Math.cos(it.rot))) < 18;
  }

  let grab = null; // { mode, it, dx, dy }
  canvas.addEventListener('pointerdown', (e) => {
    if (e.button) return;
    const [x, y] = toWorld(e), resume = !!motion;
    if (onHandle(x, y)) grab = { mode: 'turn', it: selectedItem() };
    else {
      const it = itemAt(x, y);
      select(it ? it.id : null);
      if (!it) return;
      grab = { mode: 'move', it, dx: it.x - x, dy: it.y - y };
    }
    freeze();
    grab.resume = resume;
    canvas.setPointerCapture(e.pointerId);
    canvas.style.cursor = 'grabbing';
  });
  canvas.addEventListener('pointermove', (e) => {
    const [x, y] = toWorld(e);
    if (!grab) { canvas.style.cursor = onHandle(x, y) || itemAt(x, y) ? 'grab' : 'default'; return; }
    const it = grab.it;
    if (grab.mode === 'move') { it.x = x + grab.dx; it.y = y + grab.dy; keepOnMat(it); }
    else {
      let a = Math.atan2(y - it.y, x - it.x) + Math.PI / 2;
      const snap = Math.PI / 12, near = Math.round(a / snap) * snap;
      if (e.shiftKey || Math.abs(a - near) < 0.05) a = near;
      it.rot = a;
      syncControls();
    }
    dragging = grab.moved = true;
    refresh(true);
  });
  function release() {
    if (!grab) return;
    const { it, moved, resume } = grab;
    grab = null; dragging = false;
    canvas.style.cursor = 'grab';
    if (moved) commit();
    refresh(true);
    // Moving a compass or meter changes nothing, so it should not set things off.
    if (resume || (moved && !TYPES[it.type].tool)) letGo();
  }
  canvas.addEventListener('pointerup', release);
  canvas.addEventListener('pointercancel', release);

  canvas.addEventListener('keydown', (e) => {
    const it = selectedItem();
    const key = e.key.toLowerCase();
    if ((e.ctrlKey || e.metaKey) || e.altKey) return;
    const nudge = e.shiftKey ? 1 : 10;
    const moves = { arrowleft: [-1, 0], arrowright: [1, 0], arrowup: [0, -1], arrowdown: [0, 1] };
    if (key === 'n' && state.items.length) {
      const i = state.items.indexOf(it);
      const next = state.items[(i + 1) % state.items.length];
      select(next.id); say(`${nameOf(next)} selected`);
    } else if (key === 'escape') select(null);
    else if (!it) return;
    else if (moves[key]) { it.x += moves[key][0] * nudge; it.y += moves[key][1] * nudge; keepOnMat(it); }
    else if ((key === 'q' || key === 'e') && !TYPES[it.type].noRotate) it.rot += ((key === 'q' ? -1 : 1) * Math.PI) / 12;
    else if (key === 'delete' || key === 'backspace') { e.preventDefault(); remove(it.id); return; }
    else return;
    e.preventDefault();
    if (key === 'n' || key === 'escape') return;
    syncControls(); commit(); refresh(true);
    if (!TYPES[it.type].tool) letGo();
  });
  document.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'z') { e.preventDefault(); undo(); }
  });

  /* ---------- Menu: drag out, or click to add ---------- */
  function buildPalette() {
    const groups = new Map();
    for (const [type, def] of Object.entries(TYPES)) {
      if (!groups.has(def.group)) {
        const g = document.createElement('div');
        g.className = 'palette-group';
        g.innerHTML = `<h2>${def.group}</h2><div class="palette-items${def.material ? ' compact' : ''}"></div>`;
        $('palette').append(g);
        groups.set(def.group, g.lastElementChild);
      }
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'palette-item';
      if (def.material) {
        const sw = el('span', { className: 'swatch' });
        sw.style.background = def.material.color;
        b.append(sw, def.name);
      } else {
        const c = document.createElement('canvas');
        b.append(c, def.name);
        Mag.icon(c, type);
      }
      groups.get(def.group).append(b);
      wirePaletteButton(b, type);
    }
  }

  function wirePaletteButton(b, type) {
    let drag = null, justDragged = false;
    const ghost = $('ghost');
    b.addEventListener('pointerdown', (e) => {
      if (e.button) return;
      justDragged = false;
      drag = { x: e.clientX, y: e.clientY, moved: false, it: null };
      b.setPointerCapture(e.pointerId);
    });
    b.addEventListener('pointermove', (e) => {
      if (!drag) return;
      if (!drag.moved && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 6) return;
      if (!drag.moved) { drag.moved = true; Mag.icon(ghost, type); }
      const r = canvas.getBoundingClientRect();
      const over = e.clientX > r.left && e.clientX < r.right && e.clientY > r.top && e.clientY < r.bottom;
      ghost.hidden = over;
      ghost.style.left = e.clientX + 'px'; ghost.style.top = e.clientY + 'px';
      if (over) {
        // The real object appears as soon as it is over the mat, so its field is live.
        const [x, y] = toWorld(e);
        dragging = true;
        if (!drag.it) drag.it = add(type, x, y);
        drag.it.x = x; drag.it.y = y;
        refresh(true);
      } else if (drag.it) { dropGhostItem(); }
    });
    function dropGhostItem() {
      state.items = state.items.filter((o) => o !== drag.it);
      drag.it = null;
      select(null);
      refresh(true);
    }
    const end = (e) => {
      if (!drag) return;
      ghost.hidden = true;
      justDragged = drag.moved;
      if (drag.it && e.type === 'pointercancel') dropGhostItem();
      if (drag.it) { say(`${TYPES[type].name} added`); }
      const dropped = !!drag.it;
      drag = null; dragging = false;
      if (justDragged) {
        commit(); refresh(true);
        if (dropped && !TYPES[type].tool) letGo();
      }
    };
    b.addEventListener('pointerup', end);
    b.addEventListener('pointercancel', end);
    b.addEventListener('click', () => {
      if (justDragged) { justDragged = false; return; }
      const [x, y] = freeSpot(type);
      add(type, x, y);
      say(`${TYPES[type].name} added`);
      commit();
      if (!TYPES[type].tool) letGo();
    });
  }

  /** A place on the mat with room, for items added by click or keyboard. */
  function freeSpot(type) {
    const radius = (t, it) => { const s = TYPES[t].size(it); return s.r || Math.hypot(s.w, s.h) / 2; };
    const r = radius(type, TYPES[type].defaults);
    let best = [0, 0], bestGap = -Infinity;
    for (const y of [0, -150, 150, -75, 75]) {
      for (const x of [0, -180, 180, -320, 320, -90, 90]) {
        if (x - r < view.x0 || x + r > view.x1) continue;
        const gap = Math.min(20, ...state.items.map((o) => Math.hypot(o.x - x, o.y - y) - radius(o.type, o) - r));
        if (gap > bestGap) { bestGap = gap; best = [x, y]; }
      }
    }
    return best;
  }

  /* ---------- Side panel ---------- */
  function el(tag, props, ...kids) {
    const n = Object.assign(document.createElement(tag), props);
    n.append(...kids);
    return n;
  }
  const button = (text, onclick, disabled) => el('button', { type: 'button', textContent: text, onclick, disabled: !!disabled });

  let controlSync = [];
  function slider(label, min, max, step, get, set, format) {
    const input = el('input', { type: 'range', min, max, step });
    const out = el('output', {});
    const sync = () => { input.value = get(); out.textContent = format(get()); };
    input.addEventListener('input', () => { freeze(); set(+input.value); out.textContent = format(get()); dragging = true; refresh(true); });
    input.addEventListener('change', () => { dragging = false; commit(); refresh(true); letGo(); });
    controlSync.push(sync);
    sync();
    return el('label', { className: 'control' }, el('span', { textContent: label }), out, input);
  }
  const syncControls = () => controlSync.forEach((f) => f());
  const degrees = (r) => ((Math.round((r * 180) / Math.PI) % 360) + 360) % 360;

  function buildInspector() {
    const box = $('inspector'), it = selectedItem();
    controlSync = [];
    box.hidden = !it;
    box.replaceChildren();
    if (!it) return;
    const def = TYPES[it.type];
    box.append(el('h2', { textContent: nameOf(it) }));
    const about = el('p', {
      textContent: it.mystery ? 'What is it made of? Bring a magnet close and see whether the lines bend and a force appears.' : def.about(it),
    });
    box.append(about, el('p', { className: 'force', id: 'force' }));
    const actions = el('div', { className: 'actions' });
    if (it.mystery) {
      actions.append(button('Reveal material', () => {
        delete it.mystery;
        say(`It is ${def.name.toLowerCase()}`);
        buildInspector(); commit(); refresh(true);
      }));
    }
    const change = (fn) => () => { fn(); about.textContent = def.about(it); commit(); refresh(true); letGo(); };
    if (def.current) {
      const b = button(it.on ? 'Switch off' : 'Switch on', change(() => { it.on = !it.on; b.textContent = it.on ? 'Switch off' : 'Switch on'; }));
      actions.append(b, button('Reverse current', change(() => { it.flip = !it.flip; })));
    } else if (def.poles) actions.append(button('Swap N and S', change(() => { it.flip = !it.flip; })));
    if (it.type === 'bar') actions.append(button('Cut in half', () => cut(it), it.length < 60));
    if (canMove(it)) {
      const text = () => (it.held ? 'Let it move' : 'Hold in place');
      const b = button(text(), change(() => { it.held = !it.held; b.textContent = text(); }));
      actions.append(b);
    }
    actions.append(button('Duplicate', () => duplicate(it)), button('Delete', () => remove(it.id)));
    box.append(actions);
    for (const c of def.controls) {
      box.append(slider(c.label, c.min, c.max, c.step, () => it[c.key], (v) => { it[c.key] = v; }, (v) => v + c.unit));
    }
    if (!def.noRotate) {
      box.append(slider('Angle', 0, 359, 1, () => degrees(it.rot), (v) => { it.rot = (v * Math.PI) / 180; }, (v) => v + '°'));
    }
    describeForce();
  }

  /** One plain sentence about the push or pull on the selected item. */
  function describeForce() {
    const p = $('force'), it = selectedItem();
    if (!p || !it) return;
    const f = forces.get(it.id), size = f ? Math.hypot(f[0], f[1]) : 0;
    // Only objects that carry a field can be what is pulling or pushing.
    const active = (o) => sources.byId.has(o.id) && Mag.hasField(sources.byId.get(o.id));
    const others = state.items.filter((o) => o !== it && active(o));
    if (TYPES[it.type].material && others.length && size < 0.02) {
      p.hidden = false;
      p.textContent = 'No noticeable pull or push here.';
      return;
    }
    p.hidden = !others.length || size < 0.02;
    if (p.hidden) return;
    const dist = (o) => Math.hypot(o.x - it.x, o.y - it.y);
    const o = others.reduce((a, b) => (dist(b) < dist(a) ? b : a));
    const along = (f[0] * (o.x - it.x) + f[1] * (o.y - it.y)) / (size * (dist(o) || 1));
    const how = size > 4 ? 'Strongly ' : size > 1 ? '' : 'Weakly ';
    const verb = along > 0.5 ? 'pulled towards' : along < -0.5 ? 'pushed away from' : 'pulled sideways by';
    const text = `${how}${verb} ${o.mystery ? nameOf(o).toLowerCase().replace(/.$/, o.mystery) : 'the ' + TYPES[o.type].name.toLowerCase()}`.replace('the earth', 'Earth');
    const stuck = state.show.move && isFree(it) && size < Mag.FRICTION ? ' Too weak to overcome friction.' : '';
    p.textContent = text[0].toUpperCase() + text.slice(1) + '.' + stuck;
  }

  function loadExperiment(i) {
    motion = null;
    const x = EXPERIMENTS[i];
    const hidden = (x.mystery || []).map((m) => [Math.random(), m]).sort((a, b) => a[0] - b[0]).map((p) => p[1]);
    let n = 0;
    state.items = x.items.map(([type, px, py, props]) => {
      if (type !== 'mystery') return Mag.create(type, px, py, props);
      return Mag.create(hidden[n], px, py, { ...props, mystery: 'ABCDEFGH'[n++] });
    });
    state.show = { ...state.show, lines: true, forces: false, domains: false, ...x.show };
    state.lesson = i;
    state.selected = x.select === undefined ? null : state.items[x.select].id;
    needles.clear();
    buildPanel(); commit(); refresh(true);
    say(`Experiment loaded: ${x.title}`);
  }

  function buildLesson() {
    const box = $('lesson'), i = state.lesson;
    box.hidden = i === null;
    box.replaceChildren();
    if (i !== null) {
      const x = EXPERIMENTS[i];
      box.append(
        el('h2', { textContent: x.title }),
        el('h3', { textContent: 'Look for' }), el('p', { textContent: x.look }),
        el('h3', { textContent: 'Try this' }), el('p', { textContent: x.task }),
        el('div', { className: 'actions' },
          button('Previous', () => loadExperiment(i - 1), i === 0),
          button('Next', () => loadExperiment(i + 1), i === EXPERIMENTS.length - 1),
          button('Reset', () => loadExperiment(i))),
      );
    }
    [...$('experiments').querySelectorAll('button')].forEach((b, n) => b.setAttribute('aria-current', n === i));
  }

  function syncChrome() {
    $('empty').hidden = state.items.length > 0;
    $('undo').disabled = history.length < 2;
    $('clear').disabled = !state.items.length;
    document.querySelectorAll('[data-show]').forEach((c) => { c.checked = state.show[c.dataset.show]; });
    $('density').value = state.density;
  }
  function buildPanel() { buildInspector(); buildLesson(); syncChrome(); }

  document.querySelectorAll('[data-show]').forEach((c) => c.addEventListener('change', () => {
    state.show[c.dataset.show] = c.checked;
    if (c.dataset.show === 'move') {
      freeze();
      if (c.checked) { history.push(snapshot()); letGo(); }
    }
    save(); refresh(true);
  }));
  $('density').addEventListener('input', (e) => { state.density = +e.target.value; save(); refresh(true); });
  $('undo').addEventListener('click', undo);
  $('clear').addEventListener('click', () => {
    state.items = []; state.selected = null; state.lesson = null;
    buildPanel(); commit(); refresh(true);
  });

  /* ---------- Start ---------- */
  function restore() {
    try {
      const s = JSON.parse(localStorage.getItem(SAVE_KEY));
      if (!s || !Array.isArray(s.items) || !s.items.length || s.items.some((it) => !TYPES[it.type])) return false;
      state.items = s.items;
      state.show = { ...DEFAULT_SHOW, ...s.show };
      state.density = s.density || 4;
      const lesson = EXPERIMENTS.findIndex((x) => x.title === s.lesson);
      state.lesson = lesson < 0 ? null : lesson;
      Mag.reserveIds(state.items);
      return true;
    } catch (e) { return false; }
  }
  buildPalette();
  EXPERIMENTS.forEach((x, i) => $('experiments').append(el('li', {}, button(x.title, () => loadExperiment(i)))));
  resize();
  if (restore()) { buildPanel(); commit(); refresh(true); } else loadExperiment(0);
})();
