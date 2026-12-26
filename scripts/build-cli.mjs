import { build } from 'esbuild';
import { chmodSync, mkdirSync } from 'node:fs';
import { resolve } from 'node:path';

const distDir = resolve(process.cwd(), 'dist');
mkdirSync(distDir, { recursive: true });

await build({
  entryPoints: [resolve(process.cwd(), 'src/cli/index.ts')],
  outfile: resolve(distDir, 'cli.js'),
  bundle: true,
  platform: 'node',
  target: 'node20',
  format: 'esm',
  banner: {
    js: '#!/usr/bin/env node\n',
  },
  minify: false,
  sourcemap: false,
});

try {
  chmodSync(resolve(distDir, 'cli.js'), 0o755);
} catch {
  // Windows ignores POSIX chmod
}

console.log('Built CLI -> dist/cli.js');
