import { describe, expect, it } from 'vitest';
import { contentDisposition, parseDocumentFileName } from './documents';

describe('documents d’inscription (fonctions pures)', () => {
  it('parseDocumentFileName : libellé = nom sans extension, extension en minuscules', () => {
    expect(parseDocumentFileName('Charte du club.pdf')).toEqual({
      label: 'Charte du club',
      extension: 'pdf',
    });
    expect(parseDocumentFileName('Dossier.2027.ZIP')).toEqual({
      label: 'Dossier.2027',
      extension: 'zip',
    });
    expect(parseDocumentFileName("Fiche d'adhésion 100% #2.pdf")?.label).toBe(
      "Fiche d'adhésion 100% #2",
    );
  });

  it('parseDocumentFileName refuse séparateur, libellé vide et extension non admise', () => {
    for (const name of [
      'a/b.pdf',
      'a\\b.pdf',
      '../secret.pdf',
      '.pdf',
      'notes.txt',
      'sans-extension',
      '',
    ]) {
      expect(parseDocumentFileName(name)).toBeNull();
    }
  });

  it('contentDisposition garde un nom ASCII et le nom exact en UTF-8', () => {
    expect(contentDisposition('Attestation de santé (majeur).pdf')).toBe(
      `attachment; filename="Attestation de sant_ (majeur).pdf"; filename*=UTF-8''Attestation%20de%20sant%C3%A9%20(majeur).pdf`,
    );
  });
});
