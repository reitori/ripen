export const QUOTES = [
  'Today has room for one good hour.',
  'One thing at a time.', 'Small steps still move you forward.', 'Begin before you feel ready.',
  'Slow is fine. Stopping is fine too. Just come back.', 'Done is a good place to start improving from.',
  'You only need to do the next bit.', 'Attention is a kind of care.', 'A quiet half hour can change a whole day.',
  'Leave the rest of the list alone for now.', 'Good work grows in ordinary minutes.', 'Give this your best twenty-five minutes.',
];
export const ENDINGS = [
  'Nicely done. That one is yours to keep.', 'Another one ripe. Look away from the screen for a bit.', 'That took patience. Well done.',
  'You stayed with it. Stretch, drink some water.', 'One more for the pile.', 'Good session. Let your mind wander now.',
];
export const pick = (list) => list[Math.floor(Math.random() * list.length)];
