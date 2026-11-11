import { DEFAULT_NAV_ENTRIES } from './nav-entries';

describe('DEFAULT_NAV_ENTRIES', () => {
  it('se termine par Boutique puis Partenaires', () => {
    expect(DEFAULT_NAV_ENTRIES.slice(-2)).toEqual([
      { label: 'Boutique', path: '/boutique' },
      { label: 'Partenaires', path: '/partenaires' },
    ]);
  });
});
