// Reading and writing focus history as CSV.
export function parseCSV(text) {
  const rows = [];
  let row = [];
  let cell = '';
  let quoted = false;
  const src = text.replace(/^\uFEFF/, '');
  const head = src.slice(0, src.indexOf('\n') + 1 || undefined);
  const delim = [',', ';', '\t'].sort((a, b) => head.split(b).length - head.split(a).length)[0];
  for (let i = 0; i < src.length; i += 1) {
    const c = src[i];
    if (quoted) {
      if (c === '"' && src[i + 1] === '"') { cell += '"'; i += 1; } else if (c === '"') quoted = false; else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === delim) { row.push(cell); cell = ''; } else if (c === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; } else if (c !== '\r') cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows.filter((r) => r.some((c) => c.trim()));
}

function duration(v) {
  if (!v) return null;
  const s = v.trim();
  if (/^\d+:\d{1,2}(:\d{1,2})?$/.test(s)) {
    const p = s.split(':').map(Number);
    return p.length === 3 ? p[0] * 3600 + p[1] * 60 + p[2] : p[0] * 3600 + p[1] * 60;
  }
  const m = s.match(/^(?:(\d+(?:\.\d+)?)\s*h\w*)?[\s,]*(?:(\d+(?:\.\d+)?)\s*m\w*)?[\s,]*(?:(\d+)\s*s\w*)?$/i);
  if (m && (m[1] || m[2] || m[3])) return Math.round((+m[1] || 0) * 3600 + (+m[2] || 0) * 60 + (+m[3] || 0));
  return /^\d+(\.\d+)?$/.test(s) ? Math.round(+s * 60) : null; // a bare number means minutes
}

const date = (v) => {
  if (!v) return NaN;
  const s = v.trim();
  // A date with no zone is local time; Safari-style "T" strings already are.
  const m = s.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})(?:[ T](\d{1,2}):(\d{2})(?::(\d{2}))?)?$/);
  return m ? new Date(+m[1], m[2] - 1, +m[3], +m[4] || 0, +m[5] || 0, +m[6] || 0).getTime() : Date.parse(s);
};

/** Understands Forest, Toggl Track, this app's own export, and similar files. */
export function readSessions(text) {
  const [head = [], ...rows] = parseCSV(text);
  const names = head.map((h) => h.trim().toLowerCase());
  const col = (...wanted) => { for (const w of wanted) { const i = names.indexOf(w); if (i >= 0) return i; } return -1; };
  const c = {
    start: col('start time', 'start', 'started at', 'started', 'begin', 'date'), end: col('end time', 'end', 'ended at', 'ended', 'finish'),
    startDate: col('start date'), endDate: col('end date'),
    dur: col('duration', 'focus time', 'minutes', 'duration (min)', 'length'),
    tag: col('tag', 'project', 'task', 'category', 'activity', 'tags'), note: col('note', 'notes', 'description', 'comment'),
    ok: col('is success', 'success', 'status', 'completed'),
  };
  if (c.start < 0 || (c.end < 0 && c.dur < 0)) {
    throw new Error('The file needs a start time column, and an end time or duration column.');
  }
  const out = [];
  let skipped = 0;
  for (const r of rows) {
    const at = (i) => (i >= 0 ? (r[i] || '').trim() : '');
    const start = date(c.startDate >= 0 ? `${at(c.startDate)} ${at(c.start)}` : at(c.start));
    let end = c.end >= 0 ? date(c.endDate >= 0 ? `${at(c.endDate)} ${at(c.end)}` : at(c.end)) : NaN;
    const len = duration(at(c.dur));
    if (!Number.isFinite(end) && len) end = start + len * 1000;
    const focusSec = len || Math.round((end - start) / 1000);
    if (!Number.isFinite(start) || !Number.isFinite(end) || !(focusSec > 0) || end <= start || focusSec > 864e2) { skipped += 1; continue; }
    out.push({
      start, end, focusSec, tag: at(c.tag) || 'Imported', note: at(c.note),
      status: /^(false|no|0|abandoned|failed)$/i.test(at(c.ok)) ? 'abandoned' : 'done',
    });
  }
  return { sessions: out, skipped };
}

const quote = (v) => {
  let s = String(v ?? '');
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`; // stop spreadsheets running a note as a formula
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
const iso = (t) => { const d = new Date(t); const p = (n) => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`; };

export function writeSessions(sessions, tagName, taskName = () => '') {
  const lines = [['Start', 'End', 'Minutes', 'Tag', 'Status', 'Note', 'Task']];
  for (const s of [...sessions].sort((a, b) => a.start - b.start)) {
    lines.push([iso(s.start), iso(s.end), Math.round(s.focusSec / 6) / 10, tagName(s.tagId), s.status === 'done' ? 'completed' : 'abandoned', s.note, s.taskId && taskName(s.taskId)]);
  }
  return `${lines.map((l) => l.map(quote).join(',')).join('\r\n')}\r\n`;
}
