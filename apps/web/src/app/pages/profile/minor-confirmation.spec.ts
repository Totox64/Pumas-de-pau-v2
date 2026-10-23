import { minorConfirmation } from './minor-confirmation';

describe('minorConfirmation', () => {
  it('explique que le compte devient mineur pour de bon', () => {
    const data = minorConfirmation('2010-03-14', 16);

    expect(data.title).toBe('Passer votre compte en mineur ?');
    expect(data.confirmLabel).toBe('Confirmer');
    expect(data.paragraphs).toEqual([
      'Avec la date de naissance du 14/03/2010, vous auriez 16 ans : votre compte deviendrait mineur.',
      'Vous ne pourrez plus corriger vous-même cette date pour redevenir majeur : seul le bureau du club pourra le faire.',
    ]);
  });

  it.each([
    [0, '0 an'],
    [1, '1 an'],
    [2, '2 ans'],
  ])('accorde l’âge %s', (age, text) => {
    expect(minorConfirmation('2025-01-01', age).paragraphs?.[0]).toContain(
      `vous auriez ${text} :`,
    );
  });
});
