import { DEFAULT_NAV_ENTRIES } from './nav-entries';

describe('DEFAULT_NAV_ENTRIES', () => {
  it('Accueil, Calendrier, Inscription puis Partenaires', () => {
    expect(DEFAULT_NAV_ENTRIES).toEqual([
      { label: 'Accueil', path: '/' },
      { label: 'Calendrier', path: '/calendrier' },
      { label: 'Inscription', path: '/inscription' },
      { label: 'Partenaires', path: '/partenaires' },
    ]);
  });
});
