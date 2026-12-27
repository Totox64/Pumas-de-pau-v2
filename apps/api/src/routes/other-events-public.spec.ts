/** « Autre » events on the showcase: `GET /public/events`, on the real statements. */
import type { PublicEventDto } from '@pumas/shared-contracts';
import { sqliteHarness, type SqliteHarness } from '../testing/sqlite-harness';

let h: SqliteHarness;

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2027-01-12T10:00:00Z'));
  h = await sqliteHarness();
  h.seed.team('t-u13', 'U13');
  h.seed.team('t-u11', 'U11');
});

afterEach(async () => {
  await h.flush();
  h.db.close();
  vi.useRealTimers();
});

async function published(): Promise<PublicEventDto[]> {
  const res = await h.request('/api/public/events');
  expect(res.status).toBe(200);
  return ((await res.json()) as { events: PublicEventDto[] }).events;
}

const title = (id: string, value: string) =>
  h.db.prepare('UPDATE events SET title = ? WHERE id = ?').run(value, id);

describe('GET /public/events — « Autre »', () => {
  it('sert le titre, le type et les noms des équipes, triés', async () => {
    h.seed.event({
      id: 'e1',
      teams: ['t-u13', 't-u11'],
      roles: ['coach'],
      startsAt: '2027-01-14T10:00',
      location: 'Club-house',
    });
    title('e1', 'Assemblée générale');
    expect(await published()).toEqual([
      {
        id: 'e1',
        type: 'autre',
        title: 'Assemblée générale',
        teamName: 'U11, U13',
        teamNames: ['U11', 'U13'],
        startsAt: '2027-01-14T10:00',
        endsAt: '2027-01-14T11:00',
        location: 'Club-house',
      },
    ]);
  });

  it('trie les noms des équipes comme l’espace club, nombres compris', async () => {
    h.seed.team('t-u9', 'U9');
    h.seed.event({
      id: 'e1',
      teams: ['t-u11', 't-u9'],
      startsAt: '2027-01-14T10:00',
    });
    const [event] = await published();
    expect(event.teamNames).toEqual(['U9', 'U11']);
    expect(event.teamName).toBe('U9, U11');
  });

  it('sans équipe : aucun nom, et aucun rôle dans la réponse', async () => {
    h.seed.event({
      id: 'e1',
      roles: ['officiel'],
      startsAt: '2027-01-14T10:00',
    });
    title('e1', 'Formation');
    const [event] = await published();
    expect(event.teamName).toBe('');
    expect(event.teamNames).toEqual([]);
    expect(JSON.stringify(event)).not.toContain('officiel');
  });

  it('n’expose pas un « Autre » privé', async () => {
    h.seed.event({
      id: 'e1',
      teams: ['t-u11'],
      startsAt: '2027-01-14T10:00',
    });
    h.db.exec("UPDATE events SET is_private = 1 WHERE id = 'e1'");
    expect(await published()).toEqual([]);
  });

  it('laisse un entraînement sans `teamNames`', async () => {
    h.seed.event({
      id: 'e1',
      teamId: 't-u11',
      startsAt: '2027-01-14T10:00',
    });
    const [event] = await published();
    expect(event.teamName).toBe('U11');
    expect(event).not.toHaveProperty('teamNames');
  });
});
