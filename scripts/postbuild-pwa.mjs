import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';

const source = readFileSync('public/sw.js', 'utf8');
const hash = createHash('sha256');
for (const path of ['index.html', 'bundle/app.js', 'bundle/index.css', 'manifest.webmanifest']) {
  hash.update(readFileSync('docs/' + path));
}
const { version } = JSON.parse(readFileSync('package.json', 'utf8'));
const name = 'subhunter-v' + version + '-' + hash.digest('hex').slice(0, 12);
writeFileSync('docs/sw.js', source.replace(/const CACHE_VERSION = '[^']+';/, "const CACHE_VERSION = '" + name + "';"));
