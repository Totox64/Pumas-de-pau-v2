import { of } from 'rxjs';
import { vi } from 'vitest';
import type { ExpenseReportDto } from '@pumas/shared-contracts';
import { GENERIC_FAILURE } from '../dialog/confirm-dialog';
import { expenseReportDeleteConfirmation } from './expense-report-delete-confirmation';

const REPORT: ExpenseReportDto = {
  id: 'r1',
  teamId: 't1',
  teamName: 'U15',
  place: 'Stade municipal, Oloron-Sainte-Marie',
  tripDate: '2026-11-22',
  match: null,
  payeeUserId: 'me',
  payeeName: 'Marc Darrigrand',
  createdByName: 'Laurent Etcheverry',
  createdById: 'u1',
  purpose: null,
  createdAt: '2026-11-23T08:00:00.000Z',
  totalCents: 17630,
  state: 'unpaid',
  paidOn: null,
  paidByName: null,
  exportedOn: null,
  ticketCount: 3,
};

const confirmation = (patch: Partial<ExpenseReportDto> = {}) =>
  expenseReportDeleteConfirmation({ ...REPORT, ...patch }, () => of(null));

describe('expenseReportDeleteConfirmation', () => {
  it('décrit la suppression d’une note non payée à 3 tickets', () => {
    const { action, failureMessage, ...rest } = confirmation();
    expect(rest).toEqual({
      tone: 'danger',
      kicker: 'Suppression',
      title: 'Supprimer la note de frais ?',
      detail: {
        heading: 'U15 · Stade municipal, Oloron-Sainte-Marie',
        lines: ['22/11/2026 · 176,30 €'],
      },
      paragraphs: ['La note et ses 3 tickets sont supprimés définitivement.'],
      confirmLabel: 'Supprimer',
    });
    expect(action).toBeTypeOf('function');
    expect(failureMessage).toBeTypeOf('function');
  });

  it('accorde le texte au nombre de tickets', () => {
    expect(confirmation({ ticketCount: 1 }).paragraphs).toEqual([
      'La note et son ticket sont supprimés définitivement.',
    ]);
    expect(confirmation({ ticketCount: 0 }).paragraphs).toEqual([
      'La note est supprimée définitivement.',
    ]);
  });

  it('avertit pour une note payée jamais exportée', () => {
    expect(confirmation({ state: 'paid', exportedOn: null }).warning).toBe(
      'Cette note payée n’a jamais été exportée : son archive n’existe nulle part ailleurs.',
    );
  });

  it('n’avertit pas pour une note payée déjà exportée', () => {
    expect(
      confirmation({ state: 'paid', exportedOn: '2026-11-29' }).warning,
    ).toBeUndefined();
  });

  it('lance la suppression fournie', () => {
    const run = vi.fn(() => of(null));
    expenseReportDeleteConfirmation(REPORT, run).action?.('');
    expect(run).toHaveBeenCalledOnce();
  });

  it('traite une note déjà supprimée comme un succès, sinon un message', () => {
    const { failureMessage } = confirmation();
    const failure = (code: string) => ({ error: { error: { code } } });
    expect(failureMessage?.(failure('EXPENSE_REPORT_NOT_FOUND'))).toBeNull();
    expect(failureMessage?.(failure('EXPENSE_REPORT_PAID'))).toBe(
      "Cette note est payée : elle n'est plus modifiable.",
    );
    expect(failureMessage?.(new Error('boom'))).toBe(GENERIC_FAILURE);
  });
});
