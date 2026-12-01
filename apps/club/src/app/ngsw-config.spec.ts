import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * A ticket opened in a new tab is a top-level navigation to `/api/...` with no
 * file extension: the service worker would answer it with `index.html` unless
 * the API is excluded from its navigation URLs (DT-068).
 *
 * The expense-report export chunk (jsPDF, fflate) only serves the bureau: it is
 * kept out of the prefetched `app` group and cached on first use instead
 * (DT-068). Its file name comes from `namedChunks` and the module file name.
 */

interface AssetGroup {
  readonly name: string;
  readonly installMode: string;
  readonly updateMode?: string;
  readonly resources: { readonly files: readonly string[] };
}

const config = JSON.parse(
  readFileSync(join(__dirname, '../../ngsw-config.json'), 'utf-8'),
) as { navigationUrls?: string[]; assetGroups: AssetGroup[] };

const project = JSON.parse(
  readFileSync(join(__dirname, '../../project.json'), 'utf-8'),
) as { targets: { build: { options: { namedChunks?: boolean } } } };

const EXPORT_CHUNK = '/expense-report-archive-*.js';

function group(name: string): AssetGroup | undefined {
  return config.assetGroups.find((g) => g.name === name);
}

describe('Configuration du service worker (ngsw-config.json)', () => {
  it('ne précharge pas le chunk d’export des notes de frais', () => {
    expect(group('app')?.installMode).toBe('prefetch');
    expect(group('app')?.resources.files).toContain('/*.js');
    expect(group('app')?.resources.files).toContain(`!${EXPORT_CHUNK}`);
  });

  it('met le chunk d’export en cache à sa première utilisation', () => {
    const exportGroup = group('expense-report-export');
    expect(exportGroup?.installMode).toBe('lazy');
    expect(exportGroup?.updateMode).toBe('lazy');
    expect(exportGroup?.resources.files).toEqual([EXPORT_CHUNK]);
  });

  it('nomme le chunk d’après son module (namedChunks)', () => {
    expect(project.targets.build.options.namedChunks).toBe(true);
    expect(
      existsSync(
        join(
          __dirname,
          'shared/expense-reports/export/expense-report-archive.ts',
        ),
      ),
    ).toBe(true);
    const actions = readFileSync(
      join(__dirname, 'shared/expense-reports/expense-report-actions.ts'),
      'utf-8',
    );
    expect(actions).toContain("import('./export/expense-report-archive')");
  });

  it('exclut /api/** des URLs de navigation, en gardant les valeurs par défaut d’Angular', () => {
    expect(config.navigationUrls).toEqual([
      '/**',
      '!/**/*.*',
      '!/**/*__*',
      '!/**/*__*/**',
      '!/api/**',
    ]);
  });
});
