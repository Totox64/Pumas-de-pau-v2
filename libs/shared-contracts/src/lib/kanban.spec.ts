import { describe, expect, it } from 'vitest';
import {
  KANBAN_FILE_MAX_BYTES,
  KANBAN_STATUSES,
  KANBAN_STATUS_LABELS,
  KANBAN_TEXT_MAX,
  kanbanFileFormatOf,
  kanbanTicketUrl,
  parseKanbanComment,
  parseKanbanStatus,
  parseKanbanTicketCreation,
  parseKanbanTicketEdit,
} from './kanban';

describe('constantes du Kanban', () => {
  it('donne les quatre colonnes dans l’ordre, avec leurs libellés', () => {
    expect(KANBAN_STATUSES.map((s) => KANBAN_STATUS_LABELS[s])).toEqual([
      'À faire',
      'En cours',
      'Terminé',
      'Bloqué',
    ]);
  });

  it('limite un fichier à 50 Mo et les textes à 200, 5 000 et 2 000', () => {
    expect(KANBAN_FILE_MAX_BYTES).toBe(50_000_000);
    expect(KANBAN_TEXT_MAX).toMatchObject({
      title: 200,
      description: 5000,
      comment: 2000,
    });
  });

  it('donne l’adresse d’un ticket', () => {
    expect(kanbanTicketUrl('abc')).toBe('/bureau-admin/kanban?ticket=abc');
  });
});

describe('parseKanbanTicketCreation', () => {
  it('accepte un titre seul', () => {
    expect(parseKanbanTicketCreation({ title: '  Buts  ' })).toEqual({
      title: 'Buts',
      description: '',
      assigneeIds: [],
    });
  });

  it('accepte une description à plusieurs lignes et des assignés sans doublon', () => {
    expect(
      parseKanbanTicketCreation({
        title: 'Buts',
        description: ' un\r\ndeux\ntrois ',
        assigneeIds: ['u1', 'u2', 'u1'],
      }),
    ).toEqual({
      title: 'Buts',
      description: 'un\ndeux\ntrois',
      assigneeIds: ['u1', 'u2'],
    });
  });

  it.each([
    ['titre absent', {}],
    ['titre vide', { title: '   ' }],
    ['titre trop long', { title: 'a'.repeat(201) }],
    ['titre sur deux lignes', { title: 'a\nb' }],
    ['description trop longue', { title: 'a', description: 'a'.repeat(5001) }],
    ['caractère de contrôle', { title: 'a', description: 'a\u0000b' }],
    ['description non textuelle', { title: 'a', description: 3 }],
    ['assignés non listés', { title: 'a', assigneeIds: 'u1' }],
    ['assigné vide', { title: 'a', assigneeIds: [''] }],
  ])('refuse : %s', (_, body) => {
    expect(parseKanbanTicketCreation(body)).toBeNull();
  });

  it('accepte les longueurs maximales', () => {
    expect(
      parseKanbanTicketCreation({
        title: 'a'.repeat(200),
        description: 'b'.repeat(5000),
      }),
    ).not.toBeNull();
  });

  it('refuse un corps qui n’est pas un objet', () => {
    expect(parseKanbanTicketCreation(null)).toBeNull();
    expect(parseKanbanTicketCreation([])).toBeNull();
  });
});

describe('parseKanbanTicketEdit', () => {
  it('rend le titre et la description', () => {
    expect(
      parseKanbanTicketEdit({ title: 'Buts', description: 'a\nb' }),
    ).toEqual({ title: 'Buts', description: 'a\nb' });
  });

  it('refuse un titre vide ou une description absente', () => {
    expect(parseKanbanTicketEdit({ title: '', description: '' })).toBeNull();
    expect(parseKanbanTicketEdit({ title: 'Buts' })).toBeNull();
  });
});

describe('parseKanbanStatus', () => {
  it('lit une colonne connue', () => {
    expect(parseKanbanStatus({ status: 'blocked' })).toBe('blocked');
  });

  it('refuse le reste', () => {
    expect(parseKanbanStatus({ status: 'x' })).toBeNull();
    expect(parseKanbanStatus(null)).toBeNull();
  });
});

describe('parseKanbanComment', () => {
  it('admet les retours à la ligne', () => {
    expect(parseKanbanComment({ body: ' un\ndeux ' })).toBe('un\ndeux');
  });

  it('refuse un commentaire vide ou trop long', () => {
    expect(parseKanbanComment({ body: ' \n ' })).toBeNull();
    expect(parseKanbanComment({ body: 'a'.repeat(2001) })).toBeNull();
    expect(parseKanbanComment({})).toBeNull();
  });
});

describe('kanbanFileFormatOf', () => {
  it.each([
    ['a.jpg', 'jpg'],
    ['a.JPEG', 'jpg'],
    ['a.png', 'png'],
    ['a.pdf', 'pdf'],
    ['a.docx', 'docx'],
    ['a.odt', 'odt'],
    ['a.xlsx', 'xlsx'],
    ['a.ods', 'ods'],
    ['a.CSV', 'csv'],
    ['a.b.zip', 'zip'],
  ])('%s -> %s', (name, format) => {
    expect(kanbanFileFormatOf(name)).toBe(format);
  });

  it.each(['a.webp', 'a.exe', 'a.doc', 'a', '.pdf', 'a.toString'])(
    'refuse %s',
    (name) => {
      expect(kanbanFileFormatOf(name)).toBeNull();
    },
  );
});
