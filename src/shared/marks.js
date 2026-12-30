// Kinds of pieces that the person marked, such as a mushroom of interest. Only a theme with `marks` in its theme.json
// offers this. A mark belongs to the theme and the kind, not to a session: { id: '<theme>/<name>', theme, name, marked }.
// It stays when another theme is put on, and `marked` is when it was made.
export const markId = (theme, name) => `${theme}/${name}`;
export const isMark = (r) => !!r && typeof r.id === 'string'
  && (r.deleted || (typeof r.theme === 'string' && typeof r.name === 'string' && Number.isFinite(r.marked)));

/** The names that are marked in a theme, the latest first. */
export const markedIn = (marks, theme) => marks.filter((r) => !r.deleted && r.theme === theme).sort((a, b) => b.marked - a.marked || (a.id < b.id ? -1 : 1)).map((r) => r.name);
