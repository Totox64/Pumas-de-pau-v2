import { describe, expect, it } from 'vitest';

import { injectWranglerIds } from '../tools/inject-wrangler-ids.mjs';

// Fragment representatif de wrangler.toml : blocs dev ET staging, avec des
// tokens DISTINCTS par binding (D1 / KV sessions / KV cache). C'est le contrat
// de l'injection : chaque id Terraform va sur SON binding, sans collision.
const TOML = `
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
});
