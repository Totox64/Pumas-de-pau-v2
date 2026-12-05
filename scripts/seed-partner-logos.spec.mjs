import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SCRIPTS_DIR = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.join(SCRIPTS_DIR, '..');
const SEED_DIR = path.join(REPO_ROOT, 'apps/api/seed/partner-logos');
const SCRIPT = path.join(SCRIPTS_DIR, 'seed-partner-logos.sh');
// Prints one line per call, each argument between brackets (a split one shows).
const FAKE_WRANGLER = `#!/bin/sh
printf '[%s]' "$@"
echo
`;
const CONTENT_TYPES = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml',
};

describe('seed-partner-logos — amorçage des logos dans R2', () => {
  let root;
  let fakeWrangler;
  const files = fs.readdirSync(SEED_DIR).sort();

  function run(...args) {
    const result = spawnSync(SCRIPT, args, {
      encoding: 'utf8',
      env: { ...process.env, WRANGLER: fakeWrangler },
    });
    return {
      status: result.status,
      stderr: result.stderr,
      calls: result.stdout.split('\n').filter(Boolean),
    };
  }

  beforeEach(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'seed-logos-'));
    fakeWrangler = path.join(root, 'wrangler');
    fs.writeFileSync(fakeWrangler, FAKE_WRANGLER, { mode: 0o755 });
  });

  afterEach(() => {
    fs.rmSync(root, { recursive: true, force: true });
  });

  it('dev : un appel par logo, vers pumas-media-dev, en --remote, avec le type de contenu', () => {
    const { status, calls } = run('dev');

    expect(status).toBe(0);
    expect(calls).toHaveLength(6);
    for (const file of files) {
      const call = calls.find((line) =>
        line.includes(`[pumas-media-dev/partners/${file}]`),
      );
      expect(call, file).toBeDefined();
      expect(call).toMatch(/^\[r2\]\[object\]\[put\]/);
      expect(call).toContain(
        `[--content-type][${CONTENT_TYPES[path.extname(file)]}]`,
      );
      expect(call).toContain('[--remote]');
      expect(call).not.toContain('[--local]');
    }
  });

  it('staging : bucket pumas-media-staging, en --remote', () => {
    const { calls } = run('staging');

    expect(calls).toHaveLength(6);
    for (const call of calls) {
      expect(call).toContain('[pumas-media-staging/partners/');
      expect(call).toContain('[--remote]');
    }
  });

  it('prod : un appel par logo, vers pumas-media-prod, en --remote', () => {
    const { status, calls } = run('prod');

    expect(status).toBe(0);
    expect(calls).toHaveLength(6);
    for (const file of files) {
      const call = calls.find((line) =>
        line.includes(`[pumas-media-prod/partners/${file}]`),
      );
      expect(call, file).toBeDefined();
      expect(call).toContain('[--remote]');
    }
  });

  it('local : --local et --persist-to l’état partagé, bucket pumas-media', () => {
    const { calls } = run('local');

    expect(calls).toHaveLength(6);
    for (const call of calls) {
      expect(call).toContain('[pumas-media/partners/');
      expect(call).toContain('[--local][--persist-to][');
      expect(call).toContain('/apps/api/.wrangler/state]');
      expect(call).not.toContain('[--remote]');
    }
  });

  it('chaque appel désigne le fichier du dossier d’amorçage', () => {
    const { calls } = run('dev');

    for (const file of files) {
      expect(
        calls.some((c) => c.includes(`[--file][${path.join(SEED_DIR, file)}]`)),
      ).toBe(true);
    }
  });

  it.each([[[]], [['production']]])(
    'argument absent ou inconnu (%j) : usage sur stderr, code 2, aucun appel',
    (args) => {
      const { status, stderr, calls } = run(...args);

      expect(status).toBe(2);
      expect(stderr).toContain('Usage');
      expect(calls).toEqual([]);
    },
  );

  it('les fichiers du dossier d’amorçage sont exactement les logo_file_name de la migration', () => {
    const sql = fs.readFileSync(
      path.join(REPO_ROOT, 'migrations/0016_partners.sql'),
      'utf8',
    );
    const inserted = sql.slice(sql.indexOf('INSERT INTO partners'));
    const names = [...inserted.matchAll(/'([^']+\.(?:png|jpe?g|svg|webp))'/g)]
      .map((m) => m[1])
      .sort();

    expect(files).toEqual(names);
    expect(files).toHaveLength(6);
  });
});
