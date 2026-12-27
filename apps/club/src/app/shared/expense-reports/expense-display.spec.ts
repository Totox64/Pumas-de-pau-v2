import type {
  ExpenseMatchRefDto,
  ExpenseReportDto,
} from '@pumas/shared-contracts';
import {
  EXPENSE_STATE_LABELS,
  formatDay,
  formatInstantDay,
  formatLongDay,
  formatShortDay,
  matchLabel,
  matchOptionLabel,
  placeOrPurpose,
  ticketCountLabel,
} from './expense-display';

const match = (location: string | null): ExpenseMatchRefDto => ({
  id: 'm1',
  startsAt: '2026-11-22T14:00',
  location,
});
const report = (
  m: ExpenseMatchRefDto | null,
  tripDate = '2026-11-22',
): ExpenseReportDto => ({ teamName: 'U15', match: m, tripDate }) as never;

describe('placeOrPurpose', () => {
  it('une note Club donne son motif, une note d’équipe son lieu', () => {
    expect(
      placeOrPurpose({ teamId: null, place: null, purpose: 'AG de ligue' }),
    ).toBe('AG de ligue');
    expect(
      placeOrPurpose({ teamId: 't1', place: 'Anglet', purpose: null }),
    ).toBe('Anglet');
  });
});

describe('expense-display', () => {
  it('formate un jour', () => {
    expect(formatDay('2026-11-22')).toBe('22/11/2026');
    expect(formatDay(null)).toBe('—');
  });

  it('formate un jour court et un jour long sans glisser de fuseau', () => {
    expect(formatShortDay('2026-11-22')).toBe('Dim. 22 nov.');
    expect(formatLongDay('2026-11-22')).toBe('Dimanche 22 novembre 2026');
  });

  it('donne le jour club d’un instant UTC', () => {
    expect(formatInstantDay('2026-11-23T22:30:00.000Z')).toBe('23/11/2026');
  });

  it('libelle un match proposé, avec ou sans lieu', () => {
    expect(
      matchOptionLabel(match('Stade municipal, Oloron-Sainte-Marie')),
    ).toBe('Dim. 22 nov. · Stade municipal, Oloron-Sainte-Marie');
    expect(matchOptionLabel(match(null))).toBe('Dim. 22 nov.');
  });

  it('libelle le match d’une note', () => {
    expect(
      matchLabel(report(match('Stade municipal, Oloron-Sainte-Marie'))),
    ).toBe('U15 · Stade municipal, Oloron-Sainte-Marie, dim. 22 nov.');
    expect(matchLabel(report(match(null)))).toBe('U15 · dim. 22 nov.');
    expect(matchLabel(report(null))).toBe('—');
  });

  it('libelle le nombre de tickets', () => {
    expect(ticketCountLabel(0)).toBe('Aucun ticket');
    expect(ticketCountLabel(1)).toBe('1 ticket');
    expect(ticketCountLabel(3)).toBe('3 tickets');
  });

  it('nomme les états', () => {
    expect(EXPENSE_STATE_LABELS).toEqual({ unpaid: 'Non payé', paid: 'Payé' });
  });
});
