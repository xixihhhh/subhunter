import { rmSync, mkdirSync } from 'node:fs';
import { resolve } from 'node:path';

const docsDir = resolve(process.cwd(), 'docs');
const bundleDir = resolve(docsDir, 'bundle');

mkdirSync(docsDir, { recursive: true });
rmSync(bundleDir, { recursive: true, force: true });
