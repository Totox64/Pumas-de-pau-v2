import { KANBAN_FILE_FORMATS } from '@pumas/shared-contracts';
import {
  kanbanContentType,
  kanbanFileKey,
  kanbanStorageLimit,
} from './kanban-files';

describe('kanban-files', () => {
  it('range l’objet sous son préfixe, sans le nom envoyé', () => {
    expect(kanbanFileKey({ id: 'abc', format: 'pdf' })).toBe(
      'kanban-files/abc.pdf',
    );
  });

  it('donne un type MIME à chaque format admis', () => {
    for (const format of KANBAN_FILE_FORMATS) {
      expect(kanbanContentType(format)).toMatch(/^[a-z]+\/[\w.+-]+/);
    }
    expect(kanbanContentType('csv')).toBe('text/csv; charset=utf-8');
  });

  it('lit son propre plafond, 0 s’il est absent ou illisible', () => {
    expect(kanbanStorageLimit({ KANBAN_FILES_MAX_BYTES: '1000' })).toBe(1000);
    expect(kanbanStorageLimit({})).toBe(0);
    expect(kanbanStorageLimit({ KANBAN_FILES_MAX_BYTES: '1 Go' })).toBe(0);
  });
});
