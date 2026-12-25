/**
 * Puts everything the application needs in dist/: the window and the LAN server with their
 * dependencies in one file (main), the bridge with the game (preload), and the game built by Vite.
 */
import { cpSync, existsSync, rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const path = (relative) => fileURLToPath(new URL(relative, import.meta.url));

if (!existsSync(path('../../client/dist/index.html'))) {
  console.error('Le jeu n\'est pas construit. Lance plutôt "npm run desktop" depuis la racine du projet.');
  process.exit(1);
}
rmSync(path('../dist'), { recursive: true, force: true });

const common = { bundle: true, platform: 'node', target: 'node22', logLevel: 'warning' };
await build({
  ...common,
  entryPoints: { main: path('../src/main.ts') },
  outdir: path('../dist'),
  outExtension: { '.js': '.mjs' },
  format: 'esm',
  external: ['electron', 'pg-native'],
  // Some dependencies of the server still call require().
  banner: {
    js: "import { createRequire as epiRequire } from 'node:module'; const require = epiRequire(import.meta.url);",
  },
});
// A sandboxed preload script can only be CommonJS.
await build({
  ...common,
  entryPoints: [path('../src/preload.ts')],
  outfile: path('../dist/preload.cjs'),
  format: 'cjs',
  external: ['electron'],
});
cpSync(path('../../client/dist'), path('../dist/game'), { recursive: true });
