// Writes the phone app into dist/. Run it from anywhere; it needs nothing but Node.
import fs from 'node:fs';
import path from 'node:path';
import { phoneApp } from './files.mjs';

const out = path.join(import.meta.dirname, 'dist');
const { files, headers, version } = phoneApp();
fs.rmSync(out, { recursive: true, force: true });
for (const [f, content] of [...files, ['_headers', headers]]) { const to = path.join(out, f); fs.mkdirSync(path.dirname(to), { recursive: true }); fs.writeFileSync(to, content); }
console.log(`${files.size} files, version ${version}`);
