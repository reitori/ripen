// Backups, tables, and pictures that leave the app.
import electron, { app, clipboard } from 'electron';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { TAG_COLORS } from '../../shared/colors.js';
import { readSessions, writeSessions } from '../../shared/csv.js';
import { subject } from '../../shared/tasks.js';
import { changed, inState, isMac, liveTags, my, tagName } from '../core.js';
import { openFile, save } from '../dialogs.js';
import { isData } from '../store.js';
import { clean } from './lists.js';

const canShare = isMac && !!electron.ShareMenu; // the system's share menu
inState(() => ({ canShare }));
const pickFile = async (extensions) => { const file = await openFile(extensions); return file && fs.readFileSync(file, 'utf8'); };
const stamp = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

const png = (data) => { const b = Buffer.from(data || []); if (b.readUInt32BE?.(0) !== 0x89504e47) throw new Error('That is not a picture.'); return b; };

export const files = {
  /** The weekly recap, as a PNG that the page drew. */
  savePicture: ({ name, data }) => save(path.basename(clean(name, 80)), png(data)),
  copyPicture: ({ data }) => clipboard.write([new electron.ClipboardItem({ 'image/png': new Blob([png(data)], { type: 'image/png' }) })]),
  sharePicture({ name, data }) {
    const file = path.join(app.getPath('temp'), path.basename(clean(name, 80)));
    fs.writeFileSync(file, png(data));
    new electron.ShareMenu({ filePaths: [file] }).popup(my.win ? { window: my.win } : {});
  },
  exportCSV: () => save(`Ripen ${stamp()}.csv`, writeSessions(my.store.data.sessions.filter((s) => !s.deleted), tagName, (id) => subject(id, my.store.data)?.text)),
  backup: () => save(`Ripen backup ${stamp()}.json`, JSON.stringify({ version: 1, ...my.store.lists() }, null, 1)),
  async restore() {
    const text = await pickFile(['json']);
    if (text === null) return null;
    let d; try { d = JSON.parse(text); } catch { /* checked next */ }
    if (!isData(d)) throw new Error('This is not a Ripen backup.');
    const before = my.store.data.sessions.length;
    my.store.merge(d); changed({ data: true });
    return { added: my.store.data.sessions.length - before };
  },
  async importCSV() {
    const text = await pickFile(['csv', 'tsv', 'txt']);
    if (text === null) return null;
    const { sessions, skipped } = readSessions(text);
    const known = new Set(my.store.data.sessions.filter((s) => !s.deleted).map((s) => Math.floor(s.start / 1000)));
    let added = 0;
    for (const { tag, ...s } of sessions) {
      if (known.has(Math.floor(s.start / 1000))) continue;
      const name = clean(tag, 40);
      let t = liveTags().find((x) => x.name.toLowerCase() === name.toLowerCase());
      if (!t) t = my.store.upsertTag({ id: randomUUID(), name, color: TAG_COLORS[my.store.data.tags.length % TAG_COLORS.length] });
      my.store.upsertSession({ ...s, note: clean(s.note, 4000), id: randomUUID(), tagId: t.id, mode: 'manual', plannedSec: s.focusSec });
      known.add(Math.floor(s.start / 1000)); added += 1;
    }
    changed({ data: true });
    return { added, skipped, duplicates: sessions.length - added };
  },
};
