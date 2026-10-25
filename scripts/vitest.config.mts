import { defineConfig } from 'vitest/config';

export default defineConfig(() => ({
  root: __dirname,
  cacheDir: '../node_modules/.vite/scripts',
  test: {
    name: 'scripts',
    watch: false,
    globals: true,
    environment: 'node',
    include: ['**/*.spec.mjs'],
    reporters: ['default'],
  },
}));
