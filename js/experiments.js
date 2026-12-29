/*
 * experiments.js - ready-made setups with something to look for and try.
 * items: [type, x, y, settings]. (0, 0) is the middle of the mat; y goes down.
 * mystery: materials to shuffle among items of type 'mystery' (labelled A, B, C...).
 */
(function (root) {
  'use strict';
  const Mag = root.Mag;
  const DOWN = Math.PI / 2;

  Mag.EXPERIMENTS = [
    {
      title: 'Meet the bar magnet',
      items: [['bar', 0, 0], ['compass', 170, -90], ['compass', 0, -150], ['compass', -170, 90]],
      look: 'Lines leave the north pole and return to the south pole. They never cross and never just stop.',
      task: 'Drag a compass slowly around the magnet. When is its needle exactly parallel to the magnet?',
    },
    {
      title: 'Opposite poles attract',
      items: [['bar', -150, 0], ['bar', 150, 0]], show: { forces: true },
      look: 'Lines run straight across the gap from N to S, joining the two magnets.',
      task: 'Drag one magnet closer and watch the force arrows grow. Then let go. Do the magnets speed up as the gap closes?',
    },
    {
      title: 'Like poles repel',
      items: [['bar', -150, 0], ['bar', 150, 0, { flip: true }]], show: { forces: true },
      look: 'Lines from the two north poles bend away from each other. Midway between them the field cancels to zero.',
      task: 'Push one magnet towards the other and let go. Then tilt it with the yellow handle, and let go close to the other. What does it do?',
    },
    {
      title: 'Cut a magnet in half',
      items: [['bar', 0, 0, { length: 240 }]], select: 0,
      look: 'One magnet, with one north pole and one south pole.',
      task: 'Press "Cut in half" in the panel. Did you get a lone N and a lone S? Cut a piece again and see.',
    },
    {
      title: 'Current makes a field',
      items: [['wire', 0, 0], ['compass', 90, 0], ['compass', -90, 0], ['compass', 0, 90], ['compass', 0, -90]], select: 0,
      look: 'The field goes in circles round the wire. It has no poles at all.',
      task: 'Reverse the current and watch the compasses swing round. Then switch the current off.',
    },
    {
      title: 'Two wires side by side',
      items: [['wire', -80, 0], ['wire', 80, 0]], show: { forces: true }, select: 1,
      look: 'With both currents in the same direction, lines wrap around the pair and pull the wires together.',
      task: 'Drag one wire a little and let go. Then reverse the current in one wire. Do they still move together?',
    },
    {
      title: 'From one loop to a solenoid',
      items: [['loop', -270, 0, { held: true }], ['solenoid', 120, 0, { held: true }]], select: 1,
      look: 'One loop makes a small field through its middle. Many loops in a row build a strong, even field inside the coil.',
      task: 'Change the number of turns and the length. Which settings squeeze the lines closest together?',
    },
    {
      title: 'A solenoid is like a bar magnet',
      items: [['solenoid', 0, -130, { held: true }], ['bar', 0, 150, { length: 230, held: true }]],
      look: 'Cover the objects with your hand. From the outside lines alone, can you tell which is which?',
      task: 'Delete one, then add it back. Compare the shape of the field each makes on its own.',
    },
    {
      title: 'Why use an iron core?',
      items: [['solenoid', 0, -140, { current: 3, turns: 12, length: 200, held: true }], ['electromagnet', 0, 140, { held: true }]], select: 1,
      look: 'Both coils carry the same current with the same turns. Only the lower one has iron inside.',
      task: 'Drag an iron block from the menu into the upper coil. What happens to its field?',
    },
    {
      title: 'Iron becomes a magnet',
      items: [['bar', -130, 0, { strength: 8 }], ['iron', 60, 0], ['compass', 190, 0]], show: { forces: true }, select: 0,
      look: 'Lines are drawn into the iron and come out of its far end, just as if it were a magnet.',
      task: 'Swap the poles of the magnet. Is the iron pushed away, or still pulled in?',
    },
    {
      title: 'What jumps to a magnet?',
      items: [['bar', -330, -190, { strength: 9, held: true }], ['iron', 0, -130], ['nickel', 215, 0], ['copper', 0, 130], ['wood', -215, 0]],
      select: 0,
      look: 'The magnet is held in place, marked by the screw, so it will not move by itself. The four blocks are free.',
      task: 'Predict which blocks will move. Then drag the magnet into the middle of them and let go.',
    },
    {
      title: 'A coil that grabs iron',
      items: [['solenoid', -40, 0, { current: 6, turns: 14, on: false, held: true }], ['iron', 160, 0]], select: 0,
      look: 'The coil is switched off, so there is no field and the iron stays where it is.',
      task: 'Press "Switch on". Where does the iron stop? Electric door locks use this to slide a bolt.',
    },
    {
      title: 'Are all metals magnetic?',
      items: [['bar', 0, 0, { strength: 8, held: true }], ['copper', -185, 0, { length: 120 }], ['iron', 185, 0, { length: 120 }]],
      show: { forces: true }, select: 1,
      look: 'Iron and copper are both metals, the same distance from the magnet. Lines bend into the iron but ignore the copper.',
      task: 'Replace the copper with nickel, cobalt or aluminium from the menu. Which metals jump to the magnet?',
    },
    {
      title: 'Test the mystery blocks',
      items: [['bar', -290, 0, { strength: 8, held: true }], ['mystery', 170, -195], ['mystery', 170, -65], ['mystery', 170, 65], ['mystery', 170, 195]],
      mystery: ['iron', 'nickel', 'copper', 'wood'], show: { forces: true }, select: 0,
      look: 'Four hidden materials. Two are magnetic and two are not, and they are shuffled every time.',
      task: 'Bring the magnet close to each block and let go. Decide which two are magnetic, then select a block and reveal it.',
    },
    {
      title: 'Inside a magnetic material',
      items: [['bar', -250, 0, { strength: 8 }], ['iron', 150, -90], ['copper', 150, 90]], show: { domains: true }, select: 0,
      look: 'Iron is full of tiny magnetic regions called domains. Far from a magnet they point every way and cancel out. Copper has none.',
      task: 'Drag the magnet slowly up to the iron and watch its domains line up. Let go, then pull the magnet away again.',
    },
    {
      title: 'Can a magnet work through wood?',
      items: [['bar', -130, 0, { strength: 8, held: true }], ['wood', 0, 0, { rot: DOWN, length: 200 }], ['meter', 110, 0], ['compass', 110, -110]], select: 1,
      look: 'The lines go straight through the wood as if it were not there.',
      task: 'Note the meter reading and delete the wood. Does it change? Undo that, then drop an iron block just behind the wood and let go.',
    },
    {
      title: 'The horseshoe gap',
      items: [['horseshoe', 0, -50, { rot: DOWN, strength: 7 }], ['compass', 0, 130], ['compass', -190, 20]],
      look: 'Lines jump across from N to S. Inside the metal they run all the way round the bend.',
      task: 'Drag an iron block across both poles. Where do the lines go now?',
    },
    {
      title: 'Earth is a magnet',
      items: [['earth', 0, 0], ['compass', -160, 0], ['compass', 160, 0], ['compass', 0, -170], ['compass', 0, 170]],
      look: 'Beside the equator, every red compass tip points up towards the Arctic.',
      task: 'Which pole of the magnet inside Earth is under the Arctic? Why does it have to be that one?',
    },
  ];
})(typeof globalThis !== 'undefined' ? globalThis : window);
