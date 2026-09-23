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

// Fragment representatif de wrangler.toml : blocs top-level (dev local) ET
// [env.*] (dev/staging), avec des tokens DISTINCTS par binding (D1 / KV
// sessions / KV cache). C'est le contrat de l'injection : chaque id Terraform
// va sur SON binding [env.*], sans collision, et les ids top-level (dev local,
// de VRAIS ids) ne sont JAMAIS reecrits.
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
    // Aucun placeholder dev ne subsiste.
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
    // dev intact.
    expect(out).toContain('REMPLIR_D1_DEV');
  });

  it('insère la valeur littéralement (pas d’interprétation des motifs $&/$$)', () => {
    // Défensif : même si un id contenait une séquence de remplacement JS, elle
    // doit atterrir telle quelle dans le toml (remplaceur fonction).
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

    // Contrat : une seule injection par checkout frais. Les tokens dev ayant
    // été remplacés, le garde-fou « placeholder introuvable » se déclenche.
    expect(() => injectWranglerIds(once, { env: 'dev', ...IDS })).toThrow(
      /REMPLIR_D1_DEV introuvable/,
    );
  });
});

// Le wrapper CLI est la surface dont dépend la CI (lecture des env D1_ID/…,
// validation d'arg, I/O fichier). On l'exerce en sous-processus contre un
// wrangler.toml temporaire (`WRANGLER_TOML_PATH`), sans toucher au vrai fichier.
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
    // ids top-level (dev local) préservés jusque dans le chemin CLI.
    expect(written).toContain(`database_id = "${LOCAL_D1_ID}"`);
  });

  it('sort en non-zéro (2) si l’argument <env> manque', () => {
    const res = spawnSync(process.execPath, [CLI], {
      env: { ...process.env, WRANGLER_TOML_PATH: tomlPath },
      encoding: 'utf8',
    });

    expect(res.status).toBe(2);
    // Le fichier n'est pas touché.
    expect(readFileSync(tomlPath, 'utf8')).toContain('REMPLIR_D1_DEV');
  });

  it('sort en non-zéro si un id (env) est manquant (garde-fou)', () => {
    // On retire explicitement les ids d'un éventuel env hôte : sinon un runner
    // qui exporterait D1_ID/… ferait réussir l'injection et fausserait le test.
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
