import { describe, expect, it } from 'vitest';
import { contentDisposition } from './content-disposition';

describe('contentDisposition', () => {
  it('garde un nom ASCII et le nom exact en UTF-8', () => {
    expect(contentDisposition('Attestation de santé (majeur).pdf')).toBe(
      `attachment; filename="Attestation de sant_ (majeur).pdf"; filename*=UTF-8''Attestation%20de%20sant%C3%A9%20%28majeur%29.pdf`,
    );
  });

  it('accepte la variante inline', () => {
    expect(contentDisposition('reçu.pdf', 'inline')).toBe(
      `inline; filename="re_u.pdf"; filename*=UTF-8''re%C3%A7u.pdf`,
    );
  });
});
