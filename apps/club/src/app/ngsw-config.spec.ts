import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * A ticket opened in a new tab is a top-level navigation to `/api/...` with no
 * file extension: the service worker would answer it with `index.html` unless
 * the API is excluded from its navigation URLs (DT-068).
 *
 * The export chunks of the bureau (expense reports: jsPDF, fflate; accounts:
 * xlsx) only serve the bureau: they are kept out of the prefetched `app` group
 * and cached on first use instead (DT-014, DT-068). Their file names come from
 * `namedChunks` and the module file names.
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

const EXPORT_CHUNKS = [
  '/expense-report-archive-*.js',
  '/accounts-xlsx-*.js',
] as const;

function group(name: string): AssetGroup | undefined {
  return config.assetGroups.find((g) => g.name === name);
}

describe('Configuration du service worker (ngsw-config.json)', () => {
  it('ne précharge pas les chunks d’export du bureau', () => {
    expect(group('app')?.installMode).toBe('prefetch');
    expect(group('app')?.resources.files).toContain('/*.js');
    for (const chunk of EXPORT_CHUNKS) {
      expect(group('app')?.resources.files).toContain(`!${chunk}`);
    }
  });

  it('met les chunks d’export en cache à leur première utilisation', () => {
    const exportGroup = group('bureau-exports');
    expect(exportGroup?.installMode).toBe('lazy');
    expect(exportGroup?.updateMode).toBe('lazy');
    expect(exportGroup?.resources.files).toEqual([...EXPORT_CHUNKS]);
  });

  it('nomme les chunks d’après leur module (namedChunks)', () => {
    expect(project.targets.build.options.namedChunks).toBe(true);
    const imports = [
      {
        module: 'shared/expense-reports/export/expense-report-archive.ts',
        importer: 'shared/expense-reports/expense-report-actions.ts',
        statement: "import('./export/expense-report-archive')",
      },
      {
        module: 'pages/accounts/accounts-xlsx.ts',
        importer: 'pages/accounts/accounts.ts',
        statement: "import('./accounts-xlsx')",
      },
    ];
    for (const { module, importer, statement } of imports) {
      expect(existsSync(join(__dirname, module))).toBe(true);
      expect(readFileSync(join(__dirname, importer), 'utf-8')).toContain(
        statement,
      );
    }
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
