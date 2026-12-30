import { build } from 'esbuild';
import path from 'node:path';

const root = process.cwd();

await build({
  entryPoints: {
    server: path.join(root, 'server.ts'),
    'migrate-storage-to-r2': path.join(root, 'scripts', 'migrate-storage-to-r2.ts')
  },
  outdir: path.join(root, 'dist-server'),
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node22',
  sourcemap: true,
  // Keep npm packages external so native/wasm assets resolve normally at runtime.
  packages: 'external',
  banner: {
    js: "import { createRequire as __createRequire } from 'node:module'; const require = __createRequire(import.meta.url);"
  },
  logLevel: 'info'
});

console.log('Server bundled to dist-server/server.js');
console.log('Storage migration bundled to dist-server/migrate-storage-to-r2.js');
