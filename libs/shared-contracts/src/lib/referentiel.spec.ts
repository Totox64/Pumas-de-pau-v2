import { toPublicTeam, type TeamDto } from './referentiel';

describe('toPublicTeam', () => {
  const team: TeamDto = {
    id: 't1',
    categoryId: 'c1',
    name: 'U18',
    officialDefaults: {
      arbitre: { count: 2, minLevel: 1 },
      scoreur: { count: 0, minLevel: null },
    },
    createdAt: 'now',
    updatedAt: 'now',
  };

  it('toPublicTeam omet officialDefaults (besoin interne, jamais public)', () => {
    expect(toPublicTeam(team)).toEqual({
      id: 't1',
      categoryId: 'c1',
      name: 'U18',
    });
    expect('officialDefaults' in toPublicTeam(team)).toBe(false);
  });
});
