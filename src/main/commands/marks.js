// Kinds that the person marks because they are of interest (see shared/marks.js).
import { markId } from '../../shared/marks.js';
import { changed, my } from '../core.js';
import { clean } from './lists.js';

export const marks = {
  /** Mark a kind of piece, or take the mark off again. */
  mark({ theme, name, on }) {
    const [of, kind] = [clean(theme, 200), clean(name, 80)];
    if (!of || !kind) throw new Error('There is nothing to mark.');
    const id = markId(of, kind);
    if (my.store.data.marks.some((r) => r.id === id && !r.deleted) === !!on) return;
    my.store.put('marks', on ? { id, theme: of, name: kind, marked: Date.now() } : { id, deleted: true });
    changed({ data: true });
  },
};
