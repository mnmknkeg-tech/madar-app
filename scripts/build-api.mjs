/**
 * Bundles the Vercel API function into a single self-contained ESM file.
 *
 * Why: @vercel/node passes import specifiers through verbatim without
 * bundling, so any import of repo-level .ts files from api/*.ts crashes at
 * runtime (ERR_UNSUPPORTED_DIR_IMPORT / ERR_MODULE_NOT_FOUND). Pre-bundling
 * with esbuild inlines the whole server tree into api/index.js; node_modules
 * stay external (Vercel installs them), and import.meta.url resolves to
 * api/index.js so ROOT_DIR still points at the project root.
 */
import { build } from 'esbuild';

await build({
  entryPoints: ['api/entry.ts'],
  outfile: 'api/index.js',
  bundle: true,
  platform: 'node',
  target: 'node20',
  format: 'esm',
  packages: 'external',
  sourcemap: false,
  logLevel: 'info',
});
console.log('api/index.js bundled ✅');
