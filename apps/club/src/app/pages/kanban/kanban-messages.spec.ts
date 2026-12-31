import { kanbanPartialCreationMessage } from './kanban-messages';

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
    expect(kanbanPartialCreationMessage(missing)).toBe(message);
  });
});
