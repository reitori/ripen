// A double-clickable, browser-only copy of the same web app. No server or sync credentials.
import fs from 'node:fs';
import path from 'node:path';
import { phoneApp } from './files.mjs';

const { files } = phoneApp();
const text = name => files.get(name).toString();
const data = (type, bytes) => 'data:' + type + ';base64,' + bytes.toString('base64');
const mime = { jpg: 'image/jpeg', webp: 'image/webp', png: 'image/png', svg: 'image/svg+xml', woff2: 'font/woff2', mp3: 'audio/mpeg' };
const asset = name => data(mime[name.split('.').pop()], files.get(name));
const relative = (file, ref) => path.posix.join(path.posix.dirname(file), ref);

// Data URLs have no base for relative imports. Give each module a name in the import map.
const imports = {};
for (const name of files.keys()) {
  if (!name.endsWith('.js') || name === 'sw.js') continue;
  const source = text(name)
    .replace(/from '([.][^']+)'/g, (_, ref) => "from 'cedar/" + relative(name, ref) + "'")
    .replace("new URL('./fox.png', import.meta.url).href", () => JSON.stringify(asset('ripen/trail/fox.png')))
    .replace(/"sound":"([^"]+\.mp3)"/g, (_, ref) => '"sound":"' + asset(ref) + '"');
  imports['cedar/' + name] = data('text/javascript', Buffer.from(source));
}
const html = text('index.html')
  .replace('<html ', '<html data-portable ')
  .replace(/<link rel="(?:manifest|preload|apple-touch-icon)"[^>]+>/g, '')
  .replace('href="icon-192.png"', () => 'href="' + asset('icon-192.png') + '"')
  .replace(/<link rel="stylesheet" href="([^"]+)">/g, (_, name) => {
    const css = text(name).replace(/url\(['"]?([^'")]+)['"]?\)/g, (_, ref) => 'url(' + asset(relative(name, ref)) + ')');
    return '<style>' + css + '</style>';
  })
  .replace('<script type="module" src="app.js"></script>', () =>
    '<script type="importmap">' + JSON.stringify({ imports }) + '</script>\n<script type="module">import "cedar/app.js";</script>');
const out = path.join(import.meta.dirname, '../dist/Cedar Pass.html');
fs.mkdirSync(path.dirname(out), { recursive: true });
const licenses = [...files.keys()].filter(f => /license.*\.txt$/i.test(f)).map(text);
fs.writeFileSync(out, html + '\n<!--\n' + licenses.join('\n') + '\n-->\n');
console.log(out);
