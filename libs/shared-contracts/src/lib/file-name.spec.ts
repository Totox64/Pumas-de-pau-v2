import { describe, expect, it } from 'vitest';
import { normalizeFileName } from './file-name';

describe('normalizeFileName', () => {
  it('garde le dernier segment, sans caractère de contrôle ni espace de bord', () => {
    expect(normalizeFileName('../a/ bu\u0000dget.pdf ', 100, 'fichier')).toBe(
      'budget.pdf',
    );
    expect(normalizeFileName('C:\\tmp\\scan.png', 100, 'fichier')).toBe(
      'scan.png',
    );
  });

  it('coupe au maximum donné en gardant l’extension', () => {
    expect(normalizeFileName(`${'a'.repeat(30)}.xlsx`, 12, 'fichier')).toBe(
      'aaaaaaa.xlsx',
    );
  });

  it('rend le nom de repli quand il ne reste rien', () => {
    expect(normalizeFileName(' / ', 100, 'fichier')).toBe('fichier');
  });
});
