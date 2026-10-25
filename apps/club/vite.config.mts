/// <reference types='vitest' />
import { defineConfig } from 'vite';
import angular from '@analogjs/vite-plugin-angular';
import { nxViteTsPaths } from '@nx/vite/plugins/nx-tsconfig-paths.plugin';
import { nxCopyAssetsPlugin } from '@nx/vite/plugins/nx-copy-assets.plugin';

export default defineConfig(() => ({
  root: __dirname,
  cacheDir: '../../node_modules/.vite/apps/club',
  plugins: [angular(), nxViteTsPaths(), nxCopyAssetsPlugin(['*.md'])],
  // Uncomment this if you are using workers.
  // worker: {
  //   plugins: () => [ nxViteTsPaths() ],
  // },
  test: {
    name: 'club',
    watch: false,
    globals: true,
    environment: 'jsdom',
    include: ['{src,tests}/**/*.{test,spec}.{js,mjs,cjs,ts,mts,cts,jsx,tsx}'],
    setupFiles: ['src/test-setup.ts'],
    // Pin a non-Paris zone for this project's test workers only (other
    // projects, build and serve keep the machine zone). Overrides Analog's
    // vmThreads default: thread pools do not apply env.TZ to ICU; vmForks
    // does. Guarded by src/test-environment.spec.ts.
    pool: 'vmForks',
    env: { TZ: 'Pacific/Kiritimati' },
    reporters: ['default'],
    coverage: {
      reportsDirectory: '../../coverage/apps/club',
      provider: 'v8' as const,
    },
  },
}));
