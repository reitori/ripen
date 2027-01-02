import test from 'node:test';
import assert from 'node:assert/strict';
import { known, putOnline } from '../src/main/online.js';

const KEY = 'a-key-that-cloudflare-made-1234567890'; const owner = 'a'.repeat(64); // what this Mac is known by
/** A pretend Cloudflare. `c.scripts` is what is online, `c.calls` what was asked. */
function cloudflare({ subdomain = null, scripts = {}, accounts = [{ id: 'acc' }], fail } = {}) {
  const c = { subdomain, scripts, calls: [], stored: {}, tries: 0 };
  const say = (result, status = 200) => Response.json({ success: true, errors: [], result }, { status });
  const no = (status, code, message = '') => Response.json({ success: false, errors: [{ code, message }], result: null }, { status });
  c.fetch = async (url, { method, headers, body }) => {
    const at = url.replace('https://api.cloudflare.com/client/v4', '').split('?')[0]; const who = headers.Authorization.replace('Bearer ', '');
    c.calls.push(`${method} ${at}`); c.tries += 1;
    const stop = fail?.(at, c); if (stop) return stop === 'line' ? Promise.reject(new TypeError('fetch failed')) : no(...stop);
    if (at === '/accounts/acc/workers/assets/upload') { assert.equal(who, 'ticket'); for (const [hash, f] of body) c.stored[hash] = { type: f.type, text: await f.text() }; return Object.keys(c.stored).length === c.want ? say({ jwt: 'done' }, 201) : say({}, 202); }
    if (who !== KEY) return no(400, 9109);
    if (at === '/accounts') return say(accounts);
    if (at === '/accounts/acc/workers/subdomain') { if (method === 'PUT') c.subdomain = JSON.parse(body).subdomain; return c.subdomain ? say({ subdomain: c.subdomain }) : no(404, 10007); }
    const [, name, rest] = at.match(/scripts\/([\w-]+)(.*)/);
    if (rest === '/settings') return c.scripts[name] ? say({ bindings: c.scripts[name].metadata.bindings }) : no(404, 10007);
    if (rest === '/assets-upload-session') { c.manifest = JSON.parse(body).manifest; const hashes = Object.values(c.manifest).map((m) => m.hash).filter((h) => !c.stored[h]); c.want = Object.keys(c.stored).length + hashes.length; return say(hashes.length ? { jwt: 'ticket', buckets: [hashes.slice(0, 9), hashes.slice(9)] } : { jwt: 'done', buckets: [] }); }
    if (method === 'DELETE') { delete c.scripts[name]; return say(null); }
    if (rest === '/subdomain') { assert.deepEqual(JSON.parse(body), { enabled: true, previews_enabled: false }); return say({}); }
    const parts = Object.fromEntries(body); const metadata = JSON.parse(parts.metadata); delete parts.metadata; c.scripts[name] = { metadata, parts }; return say({ id: name });
  };
  return c;
}
const wait = async () => {};

test('a new account gets an address, the app and the service', async () => {
  const c = cloudflare(); const { url, version } = await putOnline(` ${KEY}\n`, { owner, fetch: c.fetch, wait });
  assert.match(url, /^https:\/\/ripen\.tomato-[0-9a-f]{6}\.workers\.dev$/); assert.match(version, /^[0-9a-f]{12}$/);
  const { metadata, parts } = c.scripts.ripen;
  assert.ok(parts[metadata.main_module]); assert.deepEqual(metadata.migrations, { new_tag: 'v1', steps: [{ new_sqlite_classes: ['Home'] }] });
  assert.deepEqual(metadata.bindings.find((b) => b.name === 'OWNER'), { name: 'OWNER', type: 'plain_text', text: owner }); // it has an owner from the start
  assert.equal(metadata.assets.jwt, 'done'); assert.ok(metadata.assets.config._headers.includes(`connect-src 'self' wss://${new URL(url).host};`)); // the page can talk to nobody else
  const page = c.stored[c.manifest['/index.html'].hash]; assert.equal(page.type, 'text/html; charset=utf-8'); assert.match(Buffer.from(page.text, 'base64').toString(), /<title>Cedar Pass · Ripen<\/title>/);
  assert.ok(!c.manifest['/_headers']);
  for (const f of Object.values(parts)) for (const [, from] of (await f.text()).matchAll(/^import .* from '([^']+)'/gm)) assert.ok(from === 'cloudflare:workers' || parts[from.replace('./', '')], from);
});

test('doing it again keeps the address and what is stored, and sends only new files', async () => {
  const c = cloudflare({ subdomain: 'mine' }); const first = await putOnline(KEY, { owner, fetch: c.fetch, wait }); c.calls = [];
  assert.deepEqual(await putOnline(KEY, { owner, fetch: c.fetch, wait }), first); assert.equal(first.url, 'https://ripen.mine.workers.dev');
  assert.equal(c.scripts.ripen.metadata.migrations, undefined); assert.ok(!c.calls.some((x) => x.endsWith('/upload')));
});

test('one that belongs to another Mac is only taken over when somebody says so', async () => {
  const c = cloudflare({ subdomain: 'mine' }); await putOnline(KEY, { owner, fetch: c.fetch, wait }); const other = 'b'.repeat(64); const before = c.scripts.ripen;
  await assert.rejects(putOnline(KEY, { owner: other, fetch: c.fetch, wait }), (e) => e.why === 'taken'); assert.equal(c.scripts.ripen, before);
  await putOnline(KEY, { owner: other, fetch: c.fetch, wait, anew: true }); assert.equal(c.scripts.ripen.metadata.bindings.find((b) => b.name === 'OWNER').text, other);
});

test('something else named ripen stays as it is', async () => {
  const other = { metadata: { bindings: [{ type: 'kv_namespace', name: 'X' }] } };
  const c = cloudflare({ subdomain: 'mine', scripts: { ripen: other } });
  assert.equal((await putOnline(KEY, { owner, fetch: c.fetch, wait })).url, 'https://ripen-phone.mine.workers.dev'); assert.equal(c.scripts.ripen, other);
});

test('what goes wrong is said in plain words', async () => {
  const says = (words, key, about) => assert.rejects(putOnline(key, { owner, fetch: cloudflare(about).fetch, wait }), words);
  await says(/doesn’t know this key/, 'hello'); await says(/doesn’t know this key/, `${KEY}9`);
  await says(/more than one/, KEY, { accounts: [{ id: 'acc' }, { id: 'b' }] }); await says(/doesn’t open/, KEY, { accounts: [] });
  await says(/email/, KEY, { fail: (at) => /subdomain/.test(at) && [403, 10034] });
  await says(/can’t reach/, KEY, { fail: () => 'line' });
  await says(/answered: too big/, KEY, { fail: (at) => /upload-session/.test(at) && [400, 1, 'too big'] });
  const c = cloudflare({ subdomain: 'mine', fail: (at, { tries }) => tries < 3 && [503, 1] }); await putOnline(KEY, { owner, fetch: c.fetch, wait }); // a hiccup is no reason to stop
});

test('it waits until a new address is known', async () => {
  let n = 0; const fetch = async (url) => { assert.match(url, /name=ripen\.x\.workers\.dev&type=A$/); n += 1; if (n === 2) throw new TypeError('fetch failed'); return Response.json(n > 3 ? { Status: 0, Answer: [{ data: '1.2.3.4' }] } : { Status: 3 }); };
  assert.equal(await known('https://ripen.x.workers.dev', { fetch, wait }), true); assert.equal(n, 4);
  assert.equal(await known('https://ripen.x.workers.dev', { fetch: async () => Response.json({ Status: 3 }), wait }), false);
});
