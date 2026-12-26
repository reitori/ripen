// The alarm is a recording that comes with the theme, and the background noises
// are recordings too. Only the three other bells are made here, from simple tones.
let ctx;
const context = () => { ctx ??= new AudioContext(); if (ctx.state === 'suspended') ctx.resume(); rest(); return ctx; };
/** Let go of the speakers once nothing plays. An open one uses power and can keep a Mac awake. */
let resting;
function rest() {
  clearTimeout(resting);
  resting = setTimeout(() => {
    if (playing.name !== 'off') return; // stopping it calls this again
    if (alarm || ringing.size) rest(); else ctx?.suspend();
  }, 4000);
}

// ---- Bells ---------------------------------------------------------------
const BELLS = {
  chime: [[1046, 0, 1.2, 0.35], [1318, 0.16, 1.2, 0.35], [1568, 0.32, 1.6, 0.35]],
  wood: [[523, 0, 0.28, 0.6], [659, 0.17, 0.28, 0.6], [784, 0.34, 0.4, 0.6]],
  digital: [[1200, 0, 0.09, 0.3], [1200, 0.16, 0.09, 0.3], [1200, 0.32, 0.09, 0.3]],
};
export const BELL_NAMES = [['chime', 'Chime'], ['wood', 'Wood'], ['digital', 'Digital'], ['none', 'None']];
function tones(name) {
  const c = context();
  for (const [f, at, len, vol] of BELLS[name] || []) {
    const o = c.createOscillator(); const g = c.createGain(); const t = c.currentTime + 0.02 + at;
    o.frequency.value = f; o.type = name === 'digital' ? 'square' : 'sine';
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol * (name === 'digital' ? 0.4 : 0.7), t + 0.006); g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    o.connect(g).connect(c.destination); o.start(t); o.stop(t + len + 0.05);
  }
}

let sound = null; // { file, every, clip } of the theme
export function useSound(s) { if (s?.file !== sound?.file) sound = s && { ...s, clip: null }; }
async function clipOf(s) {
  s.clip ??= context().decodeAudioData(Uint8Array.from(atob(s.file.slice(s.file.indexOf(',') + 1)), (c) => c.charCodeAt(0)).buffer);
  return s.clip;
}
const ringing = new Set();
/** Fade out any recording that is still sounding. */
function hush() {
  for (const { source, gain } of ringing) { const t = ctx.currentTime; gain.gain.setValueAtTime(1, t); gain.gain.linearRampToValueAtTime(0, t + 0.2); source.stop(t + 0.25); }
  ringing.clear();
}
let turn = 0; // so a sound that took a moment to load is dropped once something else happened
async function strike(name) {
  if (name !== 'theme') { tones(name); return 2.6; }
  const mine = turn; const s = sound;
  let clip;
  try { clip = await clipOf(s); } catch { if (mine === turn) tones('chime'); return 2.6; } // no sound, or a file that can't be played
  if (mine === turn) {
    const c = context(); const source = c.createBufferSource(); const gain = c.createGain(); const v = { source, gain };
    source.buffer = clip; source.connect(gain).connect(c.destination); source.start();
    ringing.add(v); source.onended = () => ringing.delete(v);
  }
  return Math.min(Math.max(s.every || clip.duration, 1), 30);
}
export function ring(name) { stopAlarm(); hush(); turn += 1; return strike(name); }

let alarm = null;
/** Ring again and again for about 80 seconds, or until stopAlarm. */
export function startAlarm(name) {
  stopAlarm(); hush(); turn += 1;
  const me = alarm = { until: Date.now() + 78000, timer: null };
  const go = async () => {
    const wait = await strike(name === 'none' ? 'theme' : name);
    if (alarm === me) { if (Date.now() + wait * 1000 < me.until) me.timer = setTimeout(go, wait * 1000); else alarm = null; }
  };
  go();
}
export function stopAlarm() { if (!alarm) return; clearTimeout(alarm.timer); alarm = null; turn += 1; hush(); }

// ---- Background noise ----------------------------------------------------
// Real recordings, listed in src/sounds/SOUNDS.md. build/noise-sounds.py puts a
// little extra on both ends of each file, so the loop runs between two points
// inside it and the edges of the compressed audio are never heard.
export const LEAD = 0.5;
export const TAIL = 0.5;
let loaded = { name: null, clip: null }; // only the last one, because a decoded loop is large
async function loopOf(name) {
  if (loaded.name !== name) loaded = { name, clip: null };
  const me = loaded;
  me.clip ??= window.ripen.cmd('noise', name).then(({ value, error }) => {
    if (error) throw new Error(error);
    return context().decodeAudioData(new Uint8Array(value).buffer);
  });
  try { return await me.clip; } catch (e) { me.clip = null; throw e; }
}
let playing = { name: 'off' };
const volume = (v) => v * v * 1.4;
export async function playNoise(name, vol) {
  if (name === playing.name) {
    playing.vol = vol;
    playing.gain?.gain.setTargetAtTime(volume(vol), ctx.currentTime, 0.08);
    return;
  }
  if (playing.gain) { const { gain, src } = playing; gain.gain.cancelScheduledValues(ctx.currentTime); gain.gain.setTargetAtTime(0, ctx.currentTime, 0.35); src.stop(ctx.currentTime + 2); rest(); }
  const me = playing = { name, vol };
  if (name === 'off') return;
  let clip;
  try { clip = await loopOf(name); } catch { throw new Error(`The ${name} sound could not be played.`); } // choosing it again tries again
  if (playing !== me) return; // something else was chosen while it loaded
  const c = context();
  const src = c.createBufferSource(); const gain = c.createGain();
  src.buffer = clip; src.loop = true; src.loopStart = LEAD; src.loopEnd = clip.duration - TAIL;
  gain.gain.value = 0; gain.gain.setTargetAtTime(volume(me.vol), c.currentTime, 0.6);
  src.connect(gain).connect(c.destination); src.start(0, LEAD);
  Object.assign(me, { src, gain });
}
