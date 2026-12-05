import { spawnSync } from 'node:child_process';
import {
  existsSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  statSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { buildWorkerSecrets } from '../tools/write-worker-secrets.mjs';

const CLI = fileURLToPath(
  new URL('../tools/write-worker-secrets.mjs', import.meta.url),
);

describe('buildWorkerSecrets', () => {
  it('garde les requis et les facultatifs renseignés', () => {
    expect(
      buildWorkerSecrets({
        SESSION_SECRET: 's',
        VAPID_PRIVATE_KEY: 'v',
        HELLOASSO_CLIENT_ID: 'h',
        OTHER: 'x',
      }),
    ).toEqual({
      SESSION_SECRET: 's',
      VAPID_PRIVATE_KEY: 'v',
      HELLOASSO_CLIENT_ID: 'h',
    });
  });

  it('omet un facultatif vide ou absent', () => {
    expect(
      Object.keys(
        buildWorkerSecrets({
          SESSION_SECRET: 's',
          VAPID_PRIVATE_KEY: 'v',
          META_PAGE_ACCESS_TOKEN: '',
        }),
      ),
    ).toEqual(['SESSION_SECRET', 'VAPID_PRIVATE_KEY']);
  });

  it.each(['SESSION_SECRET', 'VAPID_PRIVATE_KEY'])(
    'refuse un requis vide (%s)',
    (name) => {
      const source = {
        SESSION_SECRET: 's',
        VAPID_PRIVATE_KEY: 'v',
        [name]: '',
      };
      expect(() => buildWorkerSecrets(source)).toThrow(name);
    },
  );

  it('refuse un requis absent', () => {
    expect(() => buildWorkerSecrets({ SESSION_SECRET: 's' })).toThrow(
      'VAPID_PRIVATE_KEY',
    );
  });
});

describe('write-worker-secrets (CLI)', () => {
  let dir;
  let file;

  // Runs the CLI with only PATH and the given variables in its environment.
  function run(args, secrets) {
    return spawnSync(process.execPath, [CLI, ...args], {
      encoding: 'utf8',
      env: { PATH: process.env.PATH, ...secrets },
    });
  }

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'worker-secrets-'));
    file = join(dir, 'secrets.json');
  });

  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  it('écrit un JSON 0600 qui restitue les valeurs spéciales, sans les imprimer', () => {
    const secrets = {
      SESSION_SECRET: 'a"b\\c\nd',
      VAPID_PRIVATE_KEY: 'vapid-VALUE',
      HELLOASSO_CLIENT_SECRET: "h'e$l{l}o",
    };

    const result = run([file], secrets);

    expect(result.status).toBe(0);
    expect(JSON.parse(readFileSync(file, 'utf8'))).toEqual(secrets);
    expect(statSync(file).mode & 0o777).toBe(0o600);
    const output = result.stdout + result.stderr;
    expect(output).not.toContain('a"b');
    expect(output).not.toContain('vapid-VALUE');
    expect(output).not.toContain("h'e");
    expect(output).toContain('SESSION_SECRET');
  });

  it('échoue sans rien écrire si un requis manque', () => {
    const result = run([file], { SESSION_SECRET: 's', VAPID_PRIVATE_KEY: '' });

    expect(result.status).toBe(1);
    expect(existsSync(file)).toBe(false);
    expect(result.stderr).toContain('VAPID_PRIVATE_KEY');
  });

  it('affiche l’usage sans argument', () => {
    const result = run([], { SESSION_SECRET: 's', VAPID_PRIVATE_KEY: 'v' });

    expect(result.status).toBe(2);
    expect(result.stderr).toContain('Usage');
  });
});
