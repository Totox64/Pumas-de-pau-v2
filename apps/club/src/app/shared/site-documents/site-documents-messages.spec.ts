import { HttpErrorResponse } from '@angular/common/http';
import {
  PARTNERSHIP_ERROR_CODES,
  REGISTRATION_ERROR_CODES,
} from '@pumas/shared-contracts';
import {
  documentFailureMessage,
  documentFileError,
  documentLabelError,
  fileLabel,
  fileMeta,
} from './site-documents-messages';

function apiError(code: string, status = 400): HttpErrorResponse {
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

const UNAVAILABLE = 'Les documents sont indisponibles, réessayez plus tard.';

describe('documentFailureMessage', () => {
  for (const [domain, codes] of [
    ['inscription', REGISTRATION_ERROR_CODES],
    ['partenariat', PARTNERSHIP_ERROR_CODES],
  ] as const) {
    describe(domain, () => {
      it('fichier trop lourd', () => {
        expect(
          documentFailureMessage(apiError(codes.DOCUMENT_TOO_LARGE, 413)),
        ).toBe('Ce fichier dépasse 10 Mo.');
      });

      it('type refusé', () => {
        expect(
          documentFailureMessage(apiError(codes.DOCUMENT_TYPE_REJECTED)),
        ).toBe('Type de fichier refusé. Formats admis : PDF, ZIP, DOCX, ODT.');
      });

      it('contenu non conforme : nomme le type du fichier envoyé', () => {
        expect(
          documentFailureMessage(apiError(codes.DOCUMENT_CONTENT_REJECTED), {
            extension: 'docx',
          }),
        ).toBe("Ce fichier n'est pas un DOCX valide.");
      });

      it('nom invalide', () => {
        expect(
          documentFailureMessage(apiError(codes.DOCUMENT_NAME_INVALID)),
        ).toBe("Ce nom n'est pas admis.");
      });

      it('nom déjà pris', () => {
        expect(
          documentFailureMessage(apiError(codes.DOCUMENT_NAME_TAKEN, 409)),
        ).toBe('Un document porte déjà ce nom.');
      });

      it('limite atteinte : message de la page, à défaut message commun', () => {
        const err = apiError(codes.DOCUMENT_LIMIT_REACHED, 409);
        expect(
          documentFailureMessage(err, { limitMessage: 'Un seul dossier.' }),
        ).toBe('Un seul dossier.');
        expect(documentFailureMessage(err)).toBe(
          'Nombre maximal de documents atteint.',
        );
      });

      it('document introuvable', () => {
        expect(
          documentFailureMessage(apiError(codes.DOCUMENT_NOT_FOUND, 404)),
        ).toBe("Ce document n'existe plus.");
      });

      it('stockage indisponible', () => {
        expect(
          documentFailureMessage(apiError(codes.STORAGE_UNAVAILABLE, 502)),
        ).toBe(UNAVAILABLE);
      });
    });
  }

  it('code inconnu : message d’indisponibilité', () => {
    expect(documentFailureMessage(apiError('VALIDATION_ERROR'))).toBe(
      UNAVAILABLE,
    );
  });

  it('erreur réseau : message d’indisponibilité', () => {
    expect(
      documentFailureMessage(new HttpErrorResponse({ status: 0, error: null })),
    ).toBe(UNAVAILABLE);
  });
});

describe('documentLabelError', () => {
  it('nom vide (ou fait d’espaces)', () => {
    expect(documentLabelError('')).toBe('Donnez un nom au document.');
    expect(documentLabelError('   ')).toBe('Donnez un nom au document.');
  });

  it('plus de 100 caractères', () => {
    expect(documentLabelError('a'.repeat(101))).toBe('100 caractères au plus.');
    expect(documentLabelError('a'.repeat(100))).toBeNull();
  });

  it('barre oblique ou point initial', () => {
    const message =
      'Le nom ne peut contenir ni « / » ni « \\ », ni commencer par un point.';
    expect(documentLabelError('a/b')).toBe(message);
    expect(documentLabelError('a\\b')).toBe(message);
    expect(documentLabelError('.x')).toBe(message);
  });

  it('caractère de contrôle : son propre message', () => {
    const message =
      'Le nom ne peut pas contenir de caractère de contrôle (tabulation, retour à la ligne).';
    expect(documentLabelError('Charte\tdu club')).toBe(message);
    expect(documentLabelError('Charte\ndu club')).toBe(message);
    expect(documentLabelError('Charte\u007f')).toBe(message);
  });

  it('nom valide', () => {
    expect(documentLabelError('Fiche n°1 100% #2')).toBeNull();
  });
});

describe('documentFileError', () => {
  it('admet PDF, ZIP, DOCX, ODT, extension en capitales comprise', () => {
    for (const name of ['a.pdf', 'b.zip', 'c.docx', 'd.odt', 'Bulletin.PDF']) {
      expect(documentFileError(sizedFile(name, 1000))).toBeNull();
    }
  });

  it('refuse une extension non admise', () => {
    expect(documentFileError(sizedFile('notes.txt', 1000))).toBe(
      'Type de fichier refusé. Formats admis : PDF, ZIP, DOCX, ODT.',
    );
  });

  it('refuse plus de 10 Mo, admet 10 Mo tout juste', () => {
    expect(documentFileError(sizedFile('a.pdf', 10_000_001))).toBe(
      'Ce fichier dépasse 10 Mo.',
    );
    expect(documentFileError(sizedFile('a.pdf', 10_000_000))).toBeNull();
  });

  it('refuse un fichier vide', () => {
    expect(documentFileError(sizedFile('a.pdf', 0))).toBe(
      'Ce fichier est vide.',
    );
  });
});

describe('fileLabel et fileMeta', () => {
  it('nom du fichier sans son extension', () => {
    expect(fileLabel('Bulletin d’adhésion 2027.pdf')).toBe(
      'Bulletin d’adhésion 2027',
    );
    expect(fileLabel('archive.v2.zip')).toBe('archive.v2');
  });

  it('type et taille du fichier choisi', () => {
    expect(fileMeta(sizedFile('Bulletin.PDF', 1_200_000))).toBe('PDF · 1,2 Mo');
  });
});
