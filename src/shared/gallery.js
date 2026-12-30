// What a person has collected in a theme: each kind of piece and each rare find, with the finished sessions that grew it.
/** `looks` holds [session, look] for every finished session. `kinds` is how many kinds the theme has, or 1 when it doesn't
    tell them apart. `alone(look)` says whether a rare piece hides its kind, as one with a picture of its own does. */
export function gather(looks, { kinds, rares = [], alone = () => false }) {
  const all = new Map();
  for (const rare of rares) all.set(`rare ${rare.id}`, { key: `rare ${rare.id}`, face: null, rare, sessions: [] });
  for (let face = 0; face < kinds; face++) all.set(`kind ${face}`, { key: `kind ${face}`, face, rare: null, sessions: [] });
  for (const [s, look] of [...looks].sort(([a], [b]) => b.start - a.start)) {
    if (look.rare) all.get(`rare ${look.rare.id}`)?.sessions.push(s);
    if (!look.rare || !alone(look)) all.get(`kind ${kinds > 1 ? look.face : 0}`)?.sessions.push(s);
  }
  const list = [...all.values()];
  const newest = (a, b) => !!b.rare - !!a.rare || b.sessions[0].start - a.sessions[0].start;
  return { found: list.filter((x) => x.sessions.length).sort(newest), left: list.filter((x) => !x.sessions.length).sort((a, b) => !!a.rare - !!b.rare) };
}
