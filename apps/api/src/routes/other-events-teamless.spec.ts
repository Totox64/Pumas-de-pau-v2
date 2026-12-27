/**
 * « Autre » events — an account without any team is told that a role invites
 * it, so that the Events screen loads its events (criterion 11).
 */
import type { Role } from '@pumas/shared-contracts';
import { sqliteHarness, type SqliteHarness } from '../testing/sqlite-harness';

let h: SqliteHarness;

beforeEach(async () => {
  h = await sqliteHarness();
  const account = (id: string, roles: Role[]) => h.seed.account({ id, roles });
  account('coach', ['coach']);
  account('officiel', ['officiel']);
});

afterEach(async () => {
  await h.flush();
  h.db.close();
});

async function teamsOf(as: string): Promise<unknown> {
  await h.loginAs(as);
  const res = await h.request('/api/events/teams');
  expect(res.status).toBe(200);
  return res.json();
}

describe('GET /events/teams sans aucune équipe', () => {
  it('signale un compte invité par son rôle', async () => {
    h.seed.event({
      id: 'e1',
      roles: ['coach'],
      startsAt: '2027-01-30T10:00',
    });
    expect(await teamsOf('coach')).toEqual({ teams: [], invitedByRole: true });
  });

  it('ne signale rien quand aucun de ses rôles n’est invité', async () => {
    h.seed.event({
      id: 'e1',
      roles: ['bureau-admin'],
      startsAt: '2027-01-30T10:00',
    });
    expect(await teamsOf('coach')).toEqual({ teams: [] });
    expect(await teamsOf('officiel')).toEqual({ teams: [] });
  });
});
