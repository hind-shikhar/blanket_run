import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';
import fs from 'node:fs';

/**
 * amplify_outputs.json is written by `npx ampx sandbox` and is gitignored, so
 * it is absent on a fresh clone and absent until Shikhar's sandbox is up. We
 * read it at CONFIG time and inject it, rather than importing it, so that the
 * app still builds and runs without a backend — the whole team can work on
 * screens against fixtures while the sandbox is down (§8, §12 risk row).
 */
const outputsPath = fileURLToPath(new URL('../../amplify_outputs.json', import.meta.url));
const outputs = fs.existsSync(outputsPath)
  ? JSON.parse(fs.readFileSync(outputsPath, 'utf8'))
  : null;

if (!outputs) {
  console.warn('\n  [blanket-run] amplify_outputs.json not found — starting in FIXTURE MODE.');
  console.warn('  [blanket-run] Run `npx ampx sandbox` at the repo root for the real backend.\n');
}

export default defineConfig({
  plugins: [react()],
  define: {
    __AMPLIFY_OUTPUTS__: JSON.stringify(outputs),
  },
  resolve: {
    alias: {
      '@blanket-run/domain': fileURLToPath(new URL('../../packages/domain/src/index.ts', import.meta.url)),
      '@blanket-run/ui': fileURLToPath(new URL('../../packages/ui/src/index.ts', import.meta.url)),
      // Subpaths first — Vite matches aliases in order, so a bare
      // '@blanket-run/fixtures' entry placed above would swallow
      // '@blanket-run/fixtures/hubs' and resolve it to the index.
      '@blanket-run/fixtures/hubs': fileURLToPath(new URL('../../packages/fixtures/src/hubs.ts', import.meta.url)),
      '@blanket-run/fixtures/shelters': fileURLToPath(new URL('../../packages/fixtures/src/shelters.ts', import.meta.url)),
      '@blanket-run/fixtures/volunteers': fileURLToPath(new URL('../../packages/fixtures/src/volunteers.ts', import.meta.url)),
      '@blanket-run/fixtures/ledger': fileURLToPath(new URL('../../packages/fixtures/src/ledger.ts', import.meta.url)),
      '@blanket-run/fixtures': fileURLToPath(new URL('../../packages/fixtures/src/index.ts', import.meta.url)),
    },
  },
  server: { port: 5173 },
});
