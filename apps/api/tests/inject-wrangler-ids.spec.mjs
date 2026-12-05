import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { injectWranglerIds } from '../tools/inject-wrangler-ids.mjs';

const CLI = fileURLToPath(
  new URL('../tools/inject-wrangler-ids.mjs', import.meta.url),
);

// Representative fragment of wrangler.toml: top-level blocks (local dev) AND
// [env.*] (dev/staging/prod), with DISTINCT tokens per binding (D1 / KV
// sessions / KV cache). This is the injection contract: each Terraform id goes
// to ITS [env.*] binding, without collision, and the top-level ids (local dev,
// REAL ids) are NEVER rewritten.
const LOCAL_D1_ID = 'f4fa7c85-9e0b-490b-9483-8860929e5105';
const LOCAL_KV_SESSIONS_ID = 'c75695420c4c49d39c250f8c9f191530';
const LOCAL_KV_CACHE_ID = '85bac3df9e47468f958abf99a76d0e81';

const TOML = `
[[d1_databases]]
binding = "DB"
database_id = "${LOCAL_D1_ID}"

[[kv_namespaces]]
binding = "SESSIONS"
id = "${LOCAL_KV_SESSIONS_ID}"

[[kv_namespaces]]
binding = "CACHE"
id = "${LOCAL_KV_CACHE_ID}"

[[env.dev.d1_databases]]
database_id = "REMPLIR_D1_DEV"

[[env.dev.kv_namespaces]]
binding = "SESSIONS"
id = "REMPLIR_KV_SESSIONS_DEV"

[[env.dev.kv_namespaces]]
binding = "CACHE"
id = "REMPLIR_KV_CACHE_DEV"

[[env.staging.d1_databases]]
database_id = "REMPLIR_D1_STAGING"

[[env.staging.kv_namespaces]]
binding = "SESSIONS"
id = "REMPLIR_KV_SESSIONS_STAGING"

[[env.staging.kv_namespaces]]
binding = "CACHE"
id = "REMPLIR_KV_CACHE_STAGING"

[[env.prod.d1_databases]]
database_id = "REMPLIR_D1_PROD"

[[env.prod.kv_namespaces]]
binding = "SESSIONS"
id = "REMPLIR_KV_SESSIONS_PROD"

[[env.prod.kv_namespaces]]
binding = "CACHE"
id = "REMPLIR_KV_CACHE_PROD"
`;

const IDS = {
  d1Id: 'd1-uuid-1111',
  kvSessionsId: 'kv-sessions-2222',
  kvCacheId: 'kv-cache-3333',
};

describe('injectWranglerIds', () => {
  it('substitue chaque token de l’env cible par SON id (pas de collision D1/KV)', () => {
    const out = injectWranglerIds(TOML, { env: 'dev', ...IDS });

    expect(out).toContain('database_id = "d1-uuid-1111"');
    expect(out).toContain('id = "kv-sessions-2222"');
    expect(out).toContain('id = "kv-cache-3333"');
    // No dev placeholder remains.
    expect(out).not.toContain('REMPLIR_D1_DEV');
    expect(out).not.toContain('REMPLIR_KV_SESSIONS_DEV');
    expect(out).not.toContain('REMPLIR_KV_CACHE_DEV');
  });

  it('ne touche jamais aux placeholders des AUTRES envs', () => {
    const out = injectWranglerIds(TOML, { env: 'dev', ...IDS });

    expect(out).toContain('REMPLIR_D1_STAGING');
    expect(out).toContain('REMPLIR_KV_SESSIONS_STAGING');
    expect(out).toContain('REMPLIR_KV_CACHE_STAGING');
  });

  it('accepte staging avec la même mécanique', () => {
    const out = injectWranglerIds(TOML, { env: 'staging', ...IDS });

    expect(out).toContain('database_id = "d1-uuid-1111"');
    expect(out).not.toContain('REMPLIR_D1_STAGING');
    // dev untouched.
    expect(out).toContain('REMPLIR_D1_DEV');
  });

  it('prod : substitue les trois tokens prod sans toucher dev ni staging', () => {
    const out = injectWranglerIds(TOML, { env: 'prod', ...IDS });

    expect(out).toContain('database_id = "d1-uuid-1111"');
    expect(out).toContain('id = "kv-sessions-2222"');
    expect(out).toContain('id = "kv-cache-3333"');
    expect(out).not.toContain('_PROD"');
    expect(out).toContain('REMPLIR_D1_DEV');
    expect(out).toContain('REMPLIR_D1_STAGING');
  });

  it('insère la valeur littéralement (pas d’interprétation des motifs $&/$$)', () => {
    // Defensive: even if an id contained a JS replacement sequence, it must
    // land as is in the toml (function replacer).
    const out = injectWranglerIds(TOML, {
      env: 'dev',
      ...IDS,
      d1Id: 'a$&b$$c',
    });

    expect(out).toContain('database_id = "a$&b$$c"');
  });

  it('échoue si un id est vide (garde-fou : ne jamais déployer un id bidon)', () => {
    expect(() =>
      injectWranglerIds(TOML, { env: 'dev', ...IDS, d1Id: '' }),
    ).toThrow(/REMPLIR_D1_DEV/);
  });

  it('échoue si un placeholder attendu est absent (config dérivée)', () => {
    expect(() =>
      injectWranglerIds('name = "pumas-api"\n', { env: 'dev', ...IDS }),
    ).toThrow(/REMPLIR_D1_DEV/);
  });

  it('ne réécrit JAMAIS les ids top-level (dev local, vrais ids)', () => {
    const out = injectWranglerIds(TOML, { env: 'dev', ...IDS });

    expect(out).toContain(`database_id = "${LOCAL_D1_ID}"`);
    expect(out).toContain(`id = "${LOCAL_KV_SESSIONS_ID}"`);
    expect(out).toContain(`id = "${LOCAL_KV_CACHE_ID}"`);
  });

  it('n’est pas idempotent : un second passage échoue (placeholder déjà consommé)', () => {
    const once = injectWranglerIds(TOML, { env: 'dev', ...IDS });

    // Contract: one injection per fresh checkout. The dev tokens being
    // replaced, the "placeholder not found" safeguard fires.
    expect(() => injectWranglerIds(once, { env: 'dev', ...IDS })).toThrow(
      /REMPLIR_D1_DEV introuvable/,
    );
  });
});

// The CLI wrapper is the surface CI depends on (reading D1_ID/… from the env,
// argument validation, file I/O). It is exercised as a subprocess against a
// temporary wrangler.toml (`WRANGLER_TOML_PATH`), without touching the real
// file.
describe('CLI inject-wrangler-ids.mjs', () => {
  let dir;
  let tomlPath;

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'inject-wrangler-'));
    tomlPath = join(dir, 'wrangler.toml');
    writeFileSync(tomlPath, TOML);
  });

  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  it('injecte les ids depuis les env et réécrit le fichier (sortie 0)', () => {
    const res = spawnSync(process.execPath, [CLI, 'dev'], {
      env: {
        ...process.env,
        WRANGLER_TOML_PATH: tomlPath,
        D1_ID: 'd1-cli-1111',
        KV_SESSIONS_ID: 'kv-cli-sessions-2222',
        KV_CACHE_ID: 'kv-cli-cache-3333',
      },
      encoding: 'utf8',
    });

    expect(res.status).toBe(0);
    const written = readFileSync(tomlPath, 'utf8');
    expect(written).toContain('database_id = "d1-cli-1111"');
    expect(written).toContain('id = "kv-cli-sessions-2222"');
    expect(written).not.toContain('REMPLIR_D1_DEV');
    // Top-level ids (local dev) kept through the CLI path too.
    expect(written).toContain(`database_id = "${LOCAL_D1_ID}"`);
  });

  it('sort en non-zéro (2) si l’argument <env> manque', () => {
    const res = spawnSync(process.execPath, [CLI], {
      env: { ...process.env, WRANGLER_TOML_PATH: tomlPath },
      encoding: 'utf8',
    });

    expect(res.status).toBe(2);
    // The file is untouched.
    expect(readFileSync(tomlPath, 'utf8')).toContain('REMPLIR_D1_DEV');
  });

  it('sort en non-zéro si un id (env) est manquant (garde-fou)', () => {
    // Explicitly drop the ids of a possible host env: a runner exporting
    // D1_ID/… would otherwise make the injection succeed and skew the test.
    const env = { ...process.env, WRANGLER_TOML_PATH: tomlPath };
    delete env.D1_ID;
    delete env.KV_SESSIONS_ID;
    delete env.KV_CACHE_ID;
    const res = spawnSync(process.execPath, [CLI, 'dev'], {
      env,
      encoding: 'utf8',
    });

    expect(res.status).not.toBe(0);
    expect(res.stderr).toMatch(/REMPLIR_D1_DEV/);
    expect(readFileSync(tomlPath, 'utf8')).toContain('REMPLIR_D1_DEV');
  });
});
