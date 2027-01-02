// Puts the phone app and its service online, in the person's own free Cloudflare account. It makes the same calls as
// Cloudflare's own tool (`wrangler deploy` in phone/), so that nobody needs Terminal for it:
// https://developers.cloudflare.com/workers/static-assets/direct-upload/
import { createHash } from 'node:crypto';
import path from 'node:path';
import { phoneApp, service } from '../../phone/files.mjs';

export const API = 'https://api.cloudflare.com/client/v4';
/** The page where a person makes a key for Ripen, with everything filled in. */
export const KEY_PAGE = `https://dash.cloudflare.com/profile/api-tokens?permissionGroupKeys=${encodeURIComponent(JSON.stringify([{ key: 'workers_scripts', type: 'edit' }, { key: 'account_settings', type: 'read' }]))}&accountId=*&zoneId=all&name=Ripen`;
export const SIGN_UP = 'https://dash.cloudflare.com/sign-up';

const TYPES = {
  html: 'text/html; charset=utf-8', js: 'text/javascript; charset=utf-8', css: 'text/css; charset=utf-8', txt: 'text/plain; charset=utf-8', svg: 'image/svg+xml', png: 'image/png',
  webmanifest: 'application/manifest+json', woff2: 'font/woff2', mp3: 'audio/mpeg', jpg: 'image/jpeg', webp: 'image/webp',
};
const ending = (f) => path.extname(f).slice(1);
const LOCK = 'OWNER'; // says which Mac the service belongs to. It is online from the first moment, so nobody can claim an empty one
const HOME = { name: 'HOME', type: 'durable_object_namespace', class_name: 'Home' };
const pause = (ms) => new Promise((r) => { setTimeout(r, ms); });

const WORDS = {
  key: 'Cloudflare doesn’t know this key. Copy it once more, or make a new one.',
  line: 'Ripen can’t reach Cloudflare. Check your internet, then try again.',
  email: 'Cloudflare wants to know that your email address is yours. Open the message that they sent you and click its link, then try again.',
  accounts: 'This key opens more than one Cloudflare account. Make one that is only for the account you want to use.',
  taken: 'Ripen is online in this account already, for another computer or from an earlier time.',
  none: 'This key doesn’t open a Cloudflare account. Make a new one from the button above.',
};
const problem = (why, more) => Object.assign(new Error(WORDS[why] || more), { why });

/** One call. Cloudflare wraps every answer in `{ success, errors, result }`. */
async function ask({ fetch, key, wait = pause }, where, { method = 'GET', json, form, auth = key } = {}) {
  for (let n = 0; ; n += 1) {
    let r; let got = null;
    try {
      r = await fetch(`${API}${where}`, { method, headers: { Authorization: `Bearer ${auth}`, ...(json ? { 'Content-Type': 'application/json' } : {}) }, body: json ? JSON.stringify(json) : form, redirect: 'error', signal: AbortSignal.timeout(60000) });
      got = await r.json().catch(() => null);
    } catch { if (n < 2) { await wait(1500 * (n + 1)); continue; } throw problem('line'); }
    if (r.ok && got?.success) return got.result;
    if ((r.status >= 500 || r.status === 429) && n < 3) { await wait(3000 * (n + 1)); continue; }
    const { code, message } = got?.errors?.[0] || {};
    if (code === 10034) throw problem('email');
    if (r.status === 401 || [6003, 6111, 9106, 9109, 10000, 10001].includes(code)) throw problem('key');
    throw Object.assign(problem(null, `Cloudflare answered: ${message || r.status}`), { code, status: r.status });
  }
}
const orNull = (call, ...codes) => call.catch((e) => { if (e.status === 404 || codes.includes(e.code)) return null; throw e; });

/** The first part of the address, which Cloudflare gives to an account once. */
async function space(o, account) {
  const have = await orNull(ask(o, `/accounts/${account}/workers/subdomain`), 10007);
  if (/^[a-z\d-]+$/i.test(have?.subdomain || '')) return have.subdomain;
  for (let n = 0; ; n += 1) {
    const subdomain = `tomato-${createHash('sha256').update(`${Math.random()}${Date.now()}`).digest('hex').slice(0, 6)}`; // it says nothing about the person
    try { return (await ask(o, `/accounts/${account}/workers/subdomain`, { method: 'PUT', json: { subdomain } })).subdomain; } catch (e) { if (e.code !== 10031 || n > 3) throw e; }
  }
}
/** A name that is free, or the one that Ripen already has. Something else of the person's that has this name stays as it is. */
async function place(o, account, names = ['ripen', 'ripen-phone', 'ripen-app']) {
  for (const name of names) {
    const is = await orNull(ask(o, `/accounts/${account}/workers/scripts/${name}/settings`), 10007, 10090);
    if (!is) return { name, there: false };
    if (is.bindings?.some((b) => b.type === HOME.type && b.name === HOME.name && b.class_name === HOME.class_name)) return { name, there: true, of: is.bindings.find((b) => b.name === LOCK)?.text };
  }
  throw problem(null, 'Your Cloudflare account already has something named ripen that isn’t from Ripen.');
}
async function upload(o, account, name, files) {
  const hashes = new Map(); const manifest = {};
  for (const [f, content] of files) {
    const text = content.toString('base64'); const hash = createHash('sha256').update(text + ending(f)).digest('hex').slice(0, 32);
    hashes.set(hash, { text, type: TYPES[ending(f)] || 'application/null' }); manifest[`/${f}`] = { hash, size: content.length };
  }
  const plan = await ask(o, `/accounts/${account}/workers/scripts/${name}/assets-upload-session`, { method: 'POST', json: { manifest } });
  let done = plan.buckets?.flat().length ? null : plan.jwt; // the ticket for the last step
  for (const bucket of plan.buckets || []) {
    if (!bucket.length) continue;
    const form = new FormData();
    for (const hash of bucket) form.append(hash, new File([hashes.get(hash).text], hash, { type: hashes.get(hash).type }), hash);
    done = (await ask(o, `/accounts/${account}/workers/assets/upload?base64=true`, { method: 'POST', form, auth: plan.jwt }))?.jwt || done;
  }
  if (!done) throw problem(null, 'Cloudflare didn’t take all files. Try again in a moment.');
  return done;
}

/**
 * The address, once everything is online. `key` is what the person made on KEY_PAGE, and `owner` is what the service knows
 * this Mac by. Doing it again brings it up to date. One that belongs to another Mac is only taken over with `anew`, and
 * then it forgets what it had.
 */
export async function putOnline(typed, { owner, fetch = globalThis.fetch, wait, anew = false } = {}) {
  const key = String(typed || '').replace(/\s/g, '');
  if (!/^[\w-]{20,200}$/.test(key)) throw problem('key');
  const o = { fetch, key, wait };
  const accounts = await ask(o, '/accounts');
  if (accounts.length !== 1) throw problem(accounts.length ? 'accounts' : 'none');
  const account = accounts[0].id;
  const subdomain = await space(o, account); const { name, there, of } = await place(o, account);
  if (there && of && of !== owner && !anew) throw problem('taken');
  const url = `https://${name}.${subdomain}.workers.dev`;
  const { files, headers, version } = phoneApp();
  const jwt = await upload(o, account, name, files);

  const modules = service(); const form = new FormData();
  form.append('metadata', JSON.stringify({
    main_module: [...modules.keys()][0], compatibility_date: '2026-12-01', bindings: [HOME, { name: 'ASSETS', type: 'assets' }, { name: LOCK, type: 'plain_text', text: owner }],
    ...(there ? {} : { migrations: { new_tag: 'v1', steps: [{ new_sqlite_classes: [HOME.class_name] }] } }), // its storage is made once
    assets: { jwt, config: { run_worker_first: ['/api/*'], _headers: headers.replace(' wss:', ` wss://${new URL(url).host}`) } }, // the page talks to its own service and to nobody else
  }));
  for (const [f, content] of modules) form.append(f, new File([content], f, { type: 'application/javascript+module' }), f);
  await ask(o, `/accounts/${account}/workers/scripts/${name}`, { method: 'PUT', form });
  await ask(o, `/accounts/${account}/workers/scripts/${name}/subdomain`, { method: 'POST', json: { enabled: true, previews_enabled: false } });
  return { url, version };
}

/**
 * Wait until a new address is known. A Mac that asks for it too early remembers for a while that it doesn't exist,
 * so this looks it up in Cloudflare's public directory first. Gives up quietly after about three minutes.
 */
export async function known(url, { fetch = globalThis.fetch, wait = pause } = {}) {
  for (let n = 0; n < 36; n += 1) {
    const r = await fetch(`https://cloudflare-dns.com/dns-query?name=${new URL(url).hostname}&type=A`, { headers: { Accept: 'application/dns-json' }, signal: AbortSignal.timeout(8000) }).then((x) => x.json(), () => null);
    if (r?.Answer?.length) return true;
    await wait(5000);
  }
  return false;
}
