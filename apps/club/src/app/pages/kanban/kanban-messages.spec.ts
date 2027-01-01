import { HttpErrorResponse } from '@angular/common/http';
import {
  kanbanPartialCreationMessage,
  kanbanUploadErrorMessage,
} from './kanban-messages';

describe('kanbanPartialCreationMessage', () => {
  it.each([
    [
      [{ name: 'Photos.zip', reason: 'full' }],
      'Ticket créé sans «\u00a0Photos.zip\u00a0» : espace plein (1\u00a0Go).',
    ],
    [
      [{ name: 'Photos.zip', reason: 'failed' }],
      'Ticket créé sans «\u00a0Photos.zip\u00a0» : l’envoi a échoué.',
    ],
    [
      [{ name: 'Faux.pdf', reason: 'content' }],
      'Ticket créé sans «\u00a0Faux.pdf\u00a0» : contenu refusé.',
    ],
    [
      [
        { name: 'A.zip', reason: 'full' },
        { name: 'B.pdf', reason: 'failed' },
        { name: 'C.zip', reason: 'full' },
      ],
      'Ticket créé sans «\u00a0A.zip\u00a0» ni «\u00a0C.zip\u00a0» : espace plein (1\u00a0Go) ; sans «\u00a0B.pdf\u00a0» : l’envoi a échoué.',
    ],
  ] as const)('%j', (missing, message) => {
    expect(kanbanPartialCreationMessage(missing, 1_000_000_000)).toBe(message);
  });
});

describe('plafond des messages « espace plein »', () => {
  const full = { error: { error: { code: 'STORAGE_FULL', message: 'x' } } };

  it('donne le plafond réel', () => {
    const missing = [{ name: 'A.zip', reason: 'full' as const }];
    expect(kanbanPartialCreationMessage(missing, 2_000_000_000)).toContain(
      'espace plein (2\u00a0Go)',
    );
    expect(
      kanbanUploadErrorMessage(new HttpErrorResponse(full), 500_000_000),
    ).toContain('ferait dépasser 500\u00a0Mo.');
  });

  it('sans plafond connu, n’en écrit aucun', () => {
    expect(
      kanbanUploadErrorMessage(new HttpErrorResponse(full), null),
    ).toContain('ferait dépasser la limite.');
  });
});
