import { ALL, UNASSIGNED, filterChoices, filterTickets } from './kanban-filter';
import { CAMILLE, HUGO, INES, ticket } from './testing';

const TICKETS = [
  ticket({ id: 'shared', assignees: [CAMILLE, HUGO] }),
  ticket({ id: 'mine', assignees: [CAMILLE] }),
  ticket({ id: 'free' }),
  ticket({ id: 'ines', assignees: [INES] }),
];
const ids = (filter: string) => filterTickets(TICKETS, filter).map((t) => t.id);

describe('filtre par personne', () => {
  it('« Tous » garde tout', () => {
    expect(ids(ALL)).toEqual(['shared', 'mine', 'free', 'ines']);
  });

  it('une personne : ses tickets, partagés compris, dans le même ordre', () => {
    expect(ids(CAMILLE.userId)).toEqual(['shared', 'mine']);
    expect(ids(HUGO.userId)).toEqual(['shared']);
  });

  it('« Non assigné » : les tickets sans personne', () => {
    expect(ids(UNASSIGNED)).toEqual(['free']);
  });

  it('propose « Tous », « Non assigné », « Moi », puis les autres par ordre alphabétique', () => {
    const members = [INES, HUGO, CAMILLE];
    const choices = filterChoices(members, CAMILLE.userId);
    expect(choices.fixed).toEqual([
      { value: ALL, label: 'Tous' },
      { value: UNASSIGNED, label: 'Non assigné' },
      { value: CAMILLE.userId, label: 'Moi' },
    ]);
    expect(choices.others).toEqual([
      { value: HUGO.userId, label: 'Hugo Lasserre' },
      { value: INES.userId, label: 'Inès Moulia' },
    ]);
  });

  it('seul membre du bureau : trois choix', () => {
    const choices = filterChoices([CAMILLE], CAMILLE.userId);
    expect(choices.fixed).toHaveLength(3);
    expect(choices.others).toEqual([]);
  });
});
