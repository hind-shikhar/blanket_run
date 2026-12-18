import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['**/__tests__/**/*.test.ts', 'packages/**/*.test.ts'],
    exclude: ['node_modules', 'dist', '.amplify', 'apps/web/node_modules'],
  },
});
