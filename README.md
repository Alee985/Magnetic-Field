# Magnetism Lab

An interactive mat where students drag magnets, coils, iron and compasses and see the magnetic field change live.

**Try it online:** https://alee985.github.io/Magnetic-Field/

**To use it offline:** download the project (green **Code** button, then **Download ZIP**), unzip it, and open `index.html` in any modern browser. Nothing to install.

## Files

| File | What it does |
| --- | --- |
| `js/physics.js` | Field, forces, iron and field-line calculations |
| `js/items.js` | Every object and material: its settings, currents and explanation text |
| `js/motion.js` | Movement, friction and collisions |
| `js/draw.js` | How everything looks on the mat |
| `js/experiments.js` | The guided experiments (easy to edit or add to) |
| `js/app.js` | Dragging, menu, side panel, undo, saving |
| `tests/physics.test.js` | Physics checks: `node tests/physics.test.js` |
| `tests/motion.test.js` | Movement checks: `node tests/motion.test.js` |
| `tests/serve.js` | Optional local server: `node tests/serve.js` |

## What the model simplifies

- It is a flat (2D) slice, so fields fade with distance more slowly than around real 3D magnets. Shapes and directions are right.
- Magnetic materials are made less magnetic than real ones so the lines stay readable. The order iron, steel, cobalt, nickel is simplified; real alloys vary.
- Copper, aluminium, wood and plastic are treated as having no effect. Their real effect is far too small to notice.
- Domain arrows are a simple picture of what happens inside, not a calculation.
- Field and force numbers are for comparison only, not teslas or newtons.
- Moving objects slide with friction, so weak, distant pulls move nothing. Speeds are chosen to be easy to watch. Non-magnetic blocks and Earth never move, even when bumped.
