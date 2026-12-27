/// <reference types='vitest' />
import { defineConfig } from 'vite';
import angular from '@analogjs/vite-plugin-angular';
import { nxViteTsPaths } from '@nx/vite/plugins/nx-tsconfig-paths.plugin';
import { nxCopyAssetsPlugin } from '@nx/vite/plugins/nx-copy-assets.plugin';

export default defineConfig(() => ({
  root: __dirname,
  cacheDir: '../../node_modules/.vite/apps/web',
  plugins: [angular(), nxViteTsPaths(), nxCopyAssetsPlugin(['*.md'])],
  // Uncomment this if you are using workers.
  // worker: {
  //   plugins: () => [ nxViteTsPaths() ],
  // },
  test: {
    name: 'web',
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
    // Keep the suite within a capped memory budget. Vitest derives the worker
    // count from the CPUs and the vm recycle threshold from total RAM (ignoring
    // cgroup limits), and vm workers grow file after file. Keep both settings
    // together: capping the workers alone would raise the default recycle
    // threshold, recycling alone would keep too many.
    // `vmMemoryLimit` is only read from the root config: it applies to
    // `nx test web`, not to a run started from the repository root.
    maxWorkers: 2,
    vmMemoryLimit: '400MB',
    // In a run from the repository root, Vitest rejects projects that share a
    // group but differ in `maxWorkers`. `web` shares group 1 with `club`: keep
    // `maxWorkers` equal in both configs.
    sequence: { groupOrder: 1 },
    env: { TZ: 'Pacific/Kiritimati' },
    reporters: ['default'],
    coverage: {
      reportsDirectory: '../../coverage/apps/web',
      provider: 'v8' as const,
    },
  },
}));
