import { expensePdfModel } from './expense-report-pdf-model';
import { MOCKUP_REPORT } from './testing';

const UNPAID = {
  ...MOCKUP_REPORT,
  state: 'unpaid',
  paidOn: null,
  paidByName: null,
} as const;

const CLUB = {
  ...MOCKUP_REPORT,
  teamId: null,
  teamName: null,
  place: null,
  match: null,
  purpose: 'Formation arbitre N1',
} as const;

describe('expensePdfModel', () => {
  it('reprend l’en-tête, le titre, la date et l’état de la note', () => {
    const model = expensePdfModel(MOCKUP_REPORT, '2026-11-30');
    expect(model.exportedOn).toBe('30/11/2026');
    expect(model.title).toBe('U15 · Stade municipal, Oloron-Sainte-Marie');
    expect(model.date).toBe('Dimanche 22 novembre 2026');
    expect(model.stateLabel).toBe('Payé');
    expect(model.paid).toBe(true);
  });

  it('liste les six champs dans l’ordre', () => {
    expect(expensePdfModel(MOCKUP_REPORT, '2026-11-30').fields).toEqual([
      { label: 'Personne à rembourser', value: 'Laurent Etcheverry' },
      { label: 'Lieu', value: 'Stade municipal, Oloron-Sainte-Marie' },
      { label: 'Déposée', value: 'par Laurent Etcheverry, le 23/11/2026' },
      {
        label: 'Match',
        value: 'U15 · Stade municipal, Oloron-Sainte-Marie, dim. 22 nov.',
      },
      { label: 'Paiement', value: 'Payée le 28/11/2026' },
      { label: 'Tickets joints', value: '3' },
    ]);
  });

  it('une note non payée : « Non payée » et « Non payé »', () => {
    const model = expensePdfModel(UNPAID, '2026-11-30');
    expect(model.stateLabel).toBe('Non payé');
    expect(model.paid).toBe(false);
    expect(model.fields[4]).toEqual({ label: 'Paiement', value: 'Non payée' });
  });

  it('une note sans match : « — »', () => {
    const model = expensePdfModel(
      { ...MOCKUP_REPORT, match: null },
      '2026-11-30',
    );
    expect(model.fields[3]).toEqual({ label: 'Match', value: '—' });
  });

  it('une ligne par dépense, numérotée, montant sans symbole', () => {
    const { rows } = expensePdfModel(MOCKUP_REPORT, '2026-11-30');
    expect(rows).toHaveLength(5);
    expect(rows[0]).toEqual({
      n: '1',
      type: 'Autoroute',
      comment: 'Pau – Oloron aller-retour',
      amount: '12,40',
    });
    expect(rows[4]).toEqual({
      n: '5',
      type: 'Goûter',
      comment: 'Goûter des joueurs',
      amount: '8,10',
    });
  });

  it('un commentaire absent est vide', () => {
    expect(expensePdfModel(MOCKUP_REPORT, '2026-11-30').rows[3].comment).toBe(
      '',
    );
  });

  it('les totaux par type, « — » pour un type sans dépense, puis le total', () => {
    const model = expensePdfModel(MOCKUP_REPORT, '2026-11-30');
    expect(model.totals).toEqual([
      { label: 'Autoroute', value: '12,40' },
      { label: 'Location', value: '95,00' },
      { label: 'Essence', value: '60,80' },
      { label: 'Hôtel', value: '—' },
      { label: 'Autres', value: '8,10' },
    ]);
    expect(model.grandTotal).toBe('176,30');
    expect(model.totalLabel).toBe('176,30\u00a0€');
  });

  it('une note Club : titre Club, champs sans match, lieu seulement si saisi', () => {
    const model = expensePdfModel(CLUB, '2026-11-30');
    expect(model.title).toBe('Club (hors équipe) · Formation arbitre N1');
    expect(model.date).toBe('Dimanche 22 novembre 2026');
    expect(model.fields.map((f) => f.label)).toEqual([
      'Personne à rembourser',
      'Motif',
      'Déposée',
      'Paiement',
      'Tickets joints',
    ]);
    expect(model.fields[1].value).toBe('Formation arbitre N1');
    const withPlace = expensePdfModel({ ...CLUB, place: 'Pau' }, '2026-11-30');
    expect(withPlace.fields.map((f) => f.label)).toEqual([
      'Personne à rembourser',
      'Motif',
      'Déposée',
      'Lieu',
      'Paiement',
      'Tickets joints',
    ]);
  });
});
