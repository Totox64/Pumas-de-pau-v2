import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    // The leading `*/` keeps this root file out of its own project list: otherwise
    // it becomes an unnamed project that reruns every test without project settings.
    projects: [
      '*/**/vite.config.{mjs,js,ts,mts}',
      '*/**/vitest.config.{mjs,js,ts,mts}',
    ],
  },
});
