import { HttpErrorResponse } from '@angular/common/http';
import {
  PARTNERSHIP_ERROR_CODES,
  REGISTRATION_ERROR_CODES,
  type PublicDocumentDto,
} from '@pumas/shared-contracts';
import { of } from 'rxjs';
import { vi } from 'vitest';
import {
  deleteDocumentConfirmation,
  replaceDocumentConfirmation,
} from './site-documents-confirmations';

const DOCUMENT: PublicDocumentDto = {
  fileName: 'Charte du club.pdf',
  label: 'Charte du club',
  extension: 'pdf',
  sizeBytes: 420_000,
};

function apiError(code: string, status: number): HttpErrorResponse {
  return new HttpErrorResponse({
    status,
    error: { error: { code, message: 'x' } },
  });
}

function newFile(): File {
  const file = new File(['PK'], 'charte-club-2027.docx');
  Object.defineProperty(file, 'size', { value: 420_000 });
  return file;
}

describe('replaceDocumentConfirmation', () => {
  it('textes du remplacement, carte du nouveau fichier', () => {
    const data = replaceDocumentConfirmation(DOCUMENT, newFile(), () =>
      of(null),
    );
    expect(data.kicker).toBe('Remplacement');
    expect(data.title).toBe('Remplacer « Charte du club » par ce fichier ?');
    expect(data.tone).toBeUndefined();
    expect(data.detail).toEqual({
      heading: 'charte-club-2027.docx',
      lines: ['DOCX · 420 ko'],
    });
    expect(data.paragraphs).toEqual([
      'Le nom affiché est conservé. Le fichier actuel est supprimé.',
    ]);
    expect(data.confirmLabel).toBe('Remplacer');
  });

  it('porte l’action et nomme le type du nouveau fichier en cas de contenu refusé', () => {
    const action = vi.fn(() => of(null));
    const data = replaceDocumentConfirmation(DOCUMENT, newFile(), action);
    data.action?.('');
    expect(action).toHaveBeenCalledOnce();
    expect(
      data.failureMessage?.(
        apiError(REGISTRATION_ERROR_CODES.DOCUMENT_CONTENT_REJECTED, 400),
      ),
    ).toBe("Ce fichier n'est pas un DOCX valide.");
    expect(
      data.failureMessage?.(
        apiError(REGISTRATION_ERROR_CODES.DOCUMENT_NOT_FOUND, 404),
      ),
    ).toBe("Ce document n'existe plus.");
  });
});

describe('deleteDocumentConfirmation', () => {
  it('textes de la suppression, ton danger', () => {
    const data = deleteDocumentConfirmation(DOCUMENT, () => of(null));
    expect(data.tone).toBe('danger');
    expect(data.kicker).toBe('Suppression');
    expect(data.title).toBe('Supprimer « Charte du club » ?');
    expect(data.paragraphs).toEqual([
      'Le fichier ne sera plus proposé sur le site.',
    ]);
    expect(data.confirmLabel).toBe('Supprimer');
  });

  it('porte l’action ; un document déjà supprimé satisfait l’intention', () => {
    const action = vi.fn(() => of(null));
    const data = deleteDocumentConfirmation(DOCUMENT, action);
    data.action?.('');
    expect(action).toHaveBeenCalledOnce();
    expect(
      data.failureMessage?.(
        apiError(REGISTRATION_ERROR_CODES.DOCUMENT_NOT_FOUND, 404),
      ),
    ).toBeNull();
    expect(
      data.failureMessage?.(
        apiError(PARTNERSHIP_ERROR_CODES.DOCUMENT_NOT_FOUND, 404),
      ),
    ).toBeNull();
    expect(
      data.failureMessage?.(
        apiError(REGISTRATION_ERROR_CODES.STORAGE_UNAVAILABLE, 502),
      ),
    ).toBe('Les documents sont indisponibles, réessayez plus tard.');
  });
});
