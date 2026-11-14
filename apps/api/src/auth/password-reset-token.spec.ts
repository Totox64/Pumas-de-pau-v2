import {
  generateResetToken,
  hashResetToken,
  isResetTokenShape,
} from './password-reset-token';

describe('jeton de réinitialisation', () => {
  it('génère un jeton base64url de 43 caractères, différent à chaque appel', () => {
    const a = generateResetToken();
    expect(a).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(generateResetToken()).not.toBe(a);
  });

  it('reconnaît la forme d’un jeton', () => {
    expect(isResetTokenShape(generateResetToken())).toBe(true);
    for (const bad of [
      undefined,
      42,
      '',
      'abc',
      `${'a'.repeat(43)} `,
      `${'a'.repeat(42)}+`,
      'a'.repeat(44),
    ])
      expect(isResetTokenShape(bad)).toBe(false);
  });

  it('hache de façon déterministe, sans rendre le jeton', async () => {
    const token = generateResetToken();
    const hash = await hashResetToken(token);
    expect(hash).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(hash).toBe(await hashResetToken(token));
    expect(hash).not.toBe(token);
  });
});
