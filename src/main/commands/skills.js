// The skill tree (see shared/skills.js).
import { skillPart } from '../../shared/skills.js';
import { changed, my } from '../core.js';
import { remove, restore } from './lists.js';

export const skills = {
  /** Add skills to the tree or change some of them, all in one step (see shared/skills.js). */
  saveSkills(list) {
    const now = Date.now();
    for (const s of list) {
      const old = my.store.data.skills.find((x) => x.id === s.id && !x.deleted);
      const part = skillPart(s);
      if (!old && !part.name) continue; // deleted on another Mac in the meantime
      if (part.state && part.state !== (old?.state || 'todo')) part.at = now;
      my.store.upsertSkill({ id: String(s.id), ...part }, now);
    }
    changed({ data: true });
  },
  deleteSkills: (ids) => remove('skills', ids),
  restoreSkills: (ids) => restore('skills', ids),
};
