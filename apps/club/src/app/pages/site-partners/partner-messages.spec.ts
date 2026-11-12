import { HttpErrorResponse } from '@angular/common/http';
import { PARTNERS_ERROR_CODES } from '@pumas/shared-contracts';
import {
  PARTNER_LOGO_ACCEPT,
  PARTNERS_LIMIT_MESSAGE,
  logoFileMeta,
  partnerFailureMessage,
  partnerLogoError,
  partnerNameError,
  partnerUrlError,
} from './partner-messages';

function apiError(code: string, status: number): HttpErrorResponse {
  return new HttpErrorResponse({
    status,
    error: { error: { code, message: 'x' } },
  });
}

function sizedFile(name: string, size: number): File {
  const file = new File(['x'], name);
  Object.defineProperty(file, 'size', { value: size });
  return file;
}

describe('partnerFailureMessage', () => {
  for (const [code, status, message] of [
    [PARTNERS_ERROR_CODES.LOGO_TOO_LARGE, 413, 'Ce fichier dépasse 2 Mo.'],
    [
      PARTNERS_ERROR_CODES.LOGO_TYPE_REJECTED,
      400,
      'Format refusé. Formats admis : PNG, JPEG, WebP, SVG.',
    ],
    [
      PARTNERS_ERROR_CODES.VALIDATION_ERROR,
      400,
      'Vérifiez le nom, le lien et le groupe.',
    ],
    [
      PARTNERS_ERROR_CODES.LIMIT_REACHED,
      409,
      '50 partenaires au plus : supprimez-en un pour en ajouter.',
    ],
    [PARTNERS_ERROR_CODES.NOT_FOUND, 404, "Ce partenaire n'existe plus."],
    [
      PARTNERS_ERROR_CODES.STORAGE_UNAVAILABLE,
      502,
      "L'opération a échoué. Réessayez.",
    ],
  ] as const) {
    it(`${code} : « ${message} »`, () => {
      expect(partnerFailureMessage(apiError(code, status), {})).toBe(message);
    });
  }

  it('contenu refusé : nomme le type du logo envoyé, en capitales', () => {
    expect(
      partnerFailureMessage(
        apiError(PARTNERS_ERROR_CODES.LOGO_CONTENT_REJECTED, 400),
        { logoExtension: 'svg' },
      ),
    ).toBe("Ce fichier n'est pas une image SVG valide.");
  });

  it('contenu refusé sans logo connu : message générique', () => {
    expect(
      partnerFailureMessage(
        apiError(PARTNERS_ERROR_CODES.LOGO_CONTENT_REJECTED, 400),
        {},
      ),
    ).toBe("L'opération a échoué. Réessayez.");
  });

  it('erreur réseau ou code inconnu : message générique', () => {
    expect(partnerFailureMessage(new Error('réseau'), {})).toBe(
      "L'opération a échoué. Réessayez.",
    );
    expect(
      partnerFailureMessage(
        apiError('REGISTRATION_DOCUMENT_NOT_FOUND', 404),
        {},
      ),
    ).toBe("L'opération a échoué. Réessayez.");
  });

  it('la phrase de limite est celle de la page', () => {
    expect(PARTNERS_LIMIT_MESSAGE).toBe(
      '50 partenaires au plus : supprimez-en un pour en ajouter.',
    );
  });
});

describe('validation des champs du partenaire', () => {
  it('nom : vide ou blanc refusé, sinon valide', () => {
    expect(partnerNameError('')).toBe('Donnez un nom au partenaire.');
    expect(partnerNameError('   ')).toBe('Donnez un nom au partenaire.');
    expect(partnerNameError(' Ville de Pau ')).toBeNull();
  });

  it('nom : caractère de contrôle refusé avec son propre message', () => {
    const message =
      'Le nom ne peut pas contenir de caractère de contrôle (tabulation, retour à la ligne).';
    expect(partnerNameError('Ville\tde Pau')).toBe(message);
    expect(partnerNameError('Ville\nde Pau')).toBe(message);
    expect(partnerNameError('Ville\u007fde Pau')).toBe(message);
    expect(partnerNameError(' Ville de Pau\t')).toBeNull();
  });

  it('nom : 100 caractères au plus, avec son propre message', () => {
    expect(partnerNameError(` ${'a'.repeat(100)} `)).toBeNull();
    expect(partnerNameError('a'.repeat(101))).toBe('100 caractères au plus.');
  });

  it('lien : absolu en http ou https seulement', () => {
    const message = 'Le lien commence par http:// ou https://.';
    expect(partnerUrlError('')).toBe(message);
    expect(partnerUrlError('www.pau.fr')).toBe(message);
    expect(partnerUrlError('javascript:alert(1)')).toBe(message);
    expect(partnerUrlError('ftp://pau.fr')).toBe(message);
    expect(partnerUrlError('https://www.pau.fr/accueil')).toBeNull();
    expect(partnerUrlError(' http://pau.fr ')).toBeNull();
  });

  it('lien : 500 caractères au plus, avec son propre message', () => {
    const base = 'https://www.pau.fr/';
    expect(partnerUrlError(base + 'a'.repeat(500 - base.length))).toBeNull();
    expect(partnerUrlError(base + 'a'.repeat(501 - base.length))).toBe(
      '500 caractères au plus.',
    );
  });

  it('logo : extension admise et 2 Mo au plus', () => {
    expect(partnerLogoError(sizedFile('anime.gif', 1000))).toBe(
      'Format refusé. Formats admis : PNG, JPEG, WebP, SVG.',
    );
    expect(partnerLogoError(sizedFile('logo-hd.png', 2_000_001))).toBe(
      'Ce fichier dépasse 2 Mo.',
    );
    expect(partnerLogoError(sizedFile('LOGO.SVG', 2_000_000))).toBeNull();
  });

  it('accept du sélecteur de logo', () => {
    expect(PARTNER_LOGO_ACCEPT).toBe('.png,.jpg,.jpeg,.webp,.svg');
  });

  it('ligne du logo choisi : nom, type et taille', () => {
    expect(logoFileMeta(sizedFile('logo-hd.png', 3_800_000))).toBe(
      'logo-hd.png · PNG · 3,8 Mo',
    );
    expect(logoFileMeta(sizedFile('totem.webp', 29_000))).toBe(
      'totem.webp · WEBP · 29 ko',
    );
  });
});
