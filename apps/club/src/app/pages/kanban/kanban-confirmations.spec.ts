import { EMPTY } from 'rxjs';
import { deleteTicketConfirmation } from './kanban-confirmations';
import { detail } from './testing';

const comment = (id: string) => ({
  id,
  authorId: 'ca',
  authorName: 'Camille Arrieu',
  body: 'b',
  createdAt: '2026-12-01T10:00:00.000Z',
});
const file = (id: string) => ({
  id,
  fileName: 'a.pdf',
  format: 'pdf' as const,
  sizeBytes: 1,
});

describe('deleteTicketConfirmation', () => {
  it.each([
    [0, 0, 'Le ticket est supprimé définitivement.'],
    [1, 0, 'Le ticket et son commentaire sont supprimés définitivement.'],
    [0, 2, 'Le ticket et ses 2 fichiers sont supprimés définitivement.'],
    [
      3,
      1,
      'Le ticket, ses 3 commentaires et son fichier sont supprimés définitivement.',
    ],
  ])('%i commentaire(s), %i fichier(s)', (comments, files, sentence) => {
    const ticket = detail({
      id: 't1',
      comments: Array.from({ length: comments }, (_, i) => comment(`${i}`)),
      files: Array.from({ length: files }, (_, i) => file(`${i}`)),
    });
    expect(deleteTicketConfirmation(ticket, () => EMPTY).paragraphs).toEqual([
      sentence,
    ]);
  });

  it('tient un ticket déjà supprimé pour supprimé', () => {
    const data = deleteTicketConfirmation(detail({ id: 't1' }), () => EMPTY);
    expect(
      data.failureMessage?.({
        error: { error: { code: 'KANBAN_TICKET_NOT_FOUND' } },
      }),
    ).toBeNull();
  });
});
