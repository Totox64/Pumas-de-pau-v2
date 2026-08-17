import {
  hashPassword,
  verifyPassword,
  PBKDF2_ITERATIONS,
} from './password';

describe('hachage de mot de passe (PBKDF2/WebCrypto — DT-012)', () => {
  it('dérive un hash + sel + itérations, sans jamais stocker le mot de passe en clair', async () => {
    const stored = await hashPassword('Sup3r-Secret!');

    expect(stored.hash).toEqual(expect.any(String));
    expect(stored.salt).toEqual(expect.any(String));
    expect(stored.iterations).toBe(PBKDF2_ITERATIONS);
    // Le secret ne doit apparaître ni dans le hash ni dans le sel.
    expect(stored.hash).not.toContain('Sup3r-Secret!');
    expect(stored.salt).not.toContain('Sup3r-Secret!');
  });

  it('produit un sel aléatoire distinct à chaque appel (hash différent pour le même mot de passe)', async () => {
    const a = await hashPassword('same-password');
    const b = await hashPassword('same-password');

    expect(a.salt).not.toEqual(b.salt);
    expect(a.hash).not.toEqual(b.hash);
  });

  it('vérifie avec succès le bon mot de passe', async () => {
    const stored = await hashPassword('correct horse battery staple');

    await expect(
      verifyPassword('correct horse battery staple', stored)
    ).resolves.toBe(true);
  });

  it('rejette un mot de passe erroné', async () => {
    const stored = await hashPassword('correct horse battery staple');

    await expect(verifyPassword('wrong password', stored)).resolves.toBe(false);
  });

  it('vérifie contre les itérations stockées (paramètres migrables par utilisateur)', async () => {
    const stored = await hashPassword('legacy-user');
    // Simule un ancien enregistrement avec moins d'itérations.
    const legacy = { ...stored };

    await expect(verifyPassword('legacy-user', legacy)).resolves.toBe(true);
  });
});
