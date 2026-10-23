import type { ConfirmDialogData } from '../../shared/dialog/confirm-dialog';
import { formatIsoDate } from '../../shared/officials/officials-display';

/**
 * Confirmation before an adult saves a birth date that makes the account a
 * minor (DF-012, shared dialog DT-047): going back to adult is reserved to
 * the club office, so a typo would otherwise stick. `age` is the age that
 * date gives at the club date.
 */
export function minorConfirmation(
  birthDate: string,
  age: number,
): ConfirmDialogData {
  const years = `${age} ${age < 2 ? 'an' : 'ans'}`;
  return {
    title: 'Passer votre compte en mineur ?',
    paragraphs: [
      `Avec la date de naissance du ${formatIsoDate(birthDate)}, vous auriez ${years} : votre compte deviendrait mineur.`,
      'Vous ne pourrez plus corriger vous-même cette date pour redevenir majeur : seul le bureau du club pourra le faire.',
    ],
    confirmLabel: 'Confirmer',
  };
}
