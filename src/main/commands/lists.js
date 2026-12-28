// What the commands on the saved lists have in common.
import { changed, my } from '../core.js';

/** Words from a page, without spaces around them and no longer than `most` letters. */
export const clean = (words, most) => String(words ?? '').trim().slice(0, most);

const gone = new Map(); // what was deleted since the app started, for Undo
/** Delete records of a list. Returns how many there were. */
export function remove(list, ids) {
  const old = ids.map((id) => my.store.drop(list, id)).filter(Boolean);
  for (const r of old) gone.set(`${list}|${r.id}`, r);
  if (old.length) changed({ data: true });
  return old.length;
}
/** Bring back what `remove` took away. Returns how many came back. */
export function restore(list, ids) {
  const old = ids.map((id) => gone.get(`${list}|${id}`)).filter(Boolean);
  for (const r of old) { my.store.put(list, r); gone.delete(`${list}|${r.id}`); }
  if (old.length) changed({ data: true });
  return old.length;
}
