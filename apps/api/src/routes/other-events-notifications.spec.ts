/**
 * Notifications of « Autre » events: who hears of a withdrawal, and what the
 * texts say, on the real statements (`sqliteHarness`).
 */
import { clubToday, type Role } from '@pumas/shared-contracts';
import { formatMatchStart } from '../evenements/match-open-notification';
import { runAttendancePass } from '../attendance/attendance-schedule';
import { answerKey, signAnswerToken } from '../push/answer-token';
import { sqliteHarness, type SqliteHarness } from '../testing/sqlite-harness';

const NOW = '2027-01-12T10:00:00Z';
const STARTS_AT = '2027-01-30T10:00';
const DATE = formatMatchStart(STARTS_AT);

let h: SqliteHarness;

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(NOW));
  h = await sqliteHarness();
  h.seed.team('t-u11', 'U11');
  h.seed.team('t-u13', 'U13');
  const account = (
    id: string,
    roles: Role[],
    played: string[] = [],
    coached: string[] = [],
  ) => {
    h.seed.account({ id, roles, played, coached, firstName: id });
    h.seed.subscription(id);
  };
  account('bureau', ['bureau-admin']);
  account('bureau2', ['bureau-admin']);
  account('coach11', ['coach'], [], ['t-u11']);
  account('coach13', ['coach'], [], ['t-u13']);
  account('coach-both', ['coach'], [], ['t-u11', 't-u13']);
  account('p11', ['joueur'], ['t-u11']);
  account('p13', ['joueur'], ['t-u13']);
  account('both', ['joueur'], ['t-u11', 't-u13']);
  account('ref', ['officiel']);
  account('player-ref', ['joueur', 'officiel'], ['t-u13']);
  h.db.exec(`
    CREATE TABLE sent (user_id TEXT, payload TEXT);
    CREATE TRIGGER keep_sent AFTER INSERT ON push_outbox BEGIN
      INSERT INTO sent VALUES (NEW.user_id, NEW.payload);
    END;`);
});

afterEach(async () => {
  await h.flush();
  h.db.close();
  vi.useRealTimers();
});

function seed(over: Partial<Parameters<typeof h.seed.event>[0]> = {}): void {
  h.seed.event({
    id: 'e1',
    teams: ['t-u11', 't-u13'],
    roles: ['officiel'],
    startsAt: STARTS_AT,
    leadDays: 30,
    launchedAt: '2027-01-01T10:00',
    ...over,
  });
  h.db.exec(`UPDATE events SET title = 'Loto secret' WHERE id = 'e1'`);
}

async function call(as: string, path: string, method: string, body?: unknown) {
  await h.loginAs(as);
  const res = await h.request(path, {
    method,
    headers: body === undefined ? {} : { 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  await h.flush();
  return res;
}

const answer = (as: string, userId: string, status: string) =>
  call(as, '/api/events/e1/presences/reponse', 'PUT', { userId, status });

/** Present, then absent. */
async function withdraw(userId: string): Promise<void> {
  expect((await answer(userId, userId, 'present')).status).toBe(200);
  expect((await answer(userId, userId, 'absent')).status).toBe(200);
}

const sent = () =>
  h.db
    .prepare('SELECT user_id, payload FROM sent')
    .all()
    .map((r) => ({
      userId: r['user_id'] as string,
      ...(JSON.parse(r['payload'] as string) as {
        type: string;
        title: string;
        body: string;
      }),
    }));

const withdrawals = () =>
  sent()
    .filter((n) => n.type === 'desistement')
    .map((n) => n.userId)
    .sort();

describe('désistement', () => {
  it('un joueur prévient les coachs de ses équipes, pas le bureau', async () => {
    seed();

    await withdraw('p11');

    expect(withdrawals()).toEqual(['coach-both', 'coach11']);
  });

  it('deux désistements dans deux équipes préviennent les deux coachs', async () => {
    seed();

    await withdraw('p11');
    await withdraw('p13');

    expect(withdrawals()).toEqual([
      'coach-both',
      'coach-both',
      'coach11',
      'coach13',
    ]);
  });

  it('un joueur de deux équipes : une seule notification par coach', async () => {
    seed();

    await withdraw('both');

    expect(withdrawals()).toEqual(['coach-both', 'coach11', 'coach13']);
  });

  it('pas plus d’une notification par équipe dans la fenêtre', async () => {
    seed();

    await withdraw('p11');
    await withdraw('both');

    expect(withdrawals()).toEqual([
      'coach-both',
      'coach-both',
      'coach11',
      'coach13',
    ]);
  });

  it('un invité par rôle seulement prévient le bureau', async () => {
    seed();

    await withdraw('ref');

    expect(withdrawals()).toEqual(['bureau', 'bureau2']);
  });

  it('un membre du bureau qui se désiste est notifié comme les autres', async () => {
    seed({ roles: ['bureau-admin'] });

    await withdraw('bureau');

    expect(withdrawals()).toEqual(['bureau', 'bureau2']);
  });

  it('un coach joueur qui se désiste est notifié comme les autres coachs', async () => {
    h.seed.account({
      id: 'coach-player',
      roles: ['coach', 'joueur'],
      played: ['t-u11'],
      coached: ['t-u11'],
    });
    h.seed.subscription('coach-player');
    seed();

    await withdraw('coach-player');

    expect(withdrawals()).toEqual(['coach-both', 'coach-player', 'coach11']);
  });

  it('un joueur aussi invité par rôle prévient ses coachs', async () => {
    seed();

    await withdraw('player-ref');

    expect(withdrawals()).toEqual(['coach-both', 'coach13']);
  });

  it('un coach qui saisit sa propre réponse depuis la liste prévient aussi', async () => {
    seed({ roles: ['coach'] });

    for (const status of ['present', 'absent'])
      await call('coach11', '/api/events/e1/presences/reponse', 'PUT', {
        userId: 'coach11',
        status,
      });

    expect(withdrawals()).toEqual(['bureau', 'bureau2']);
  });

  it('même résultat par le bouton de la notification', async () => {
    seed();
    await answer('p11', 'p11', 'present');
    const token = await signAnswerToken(await answerKey(h.env.SESSION_SECRET), {
      kind: 'presence',
      eventId: 'e1',
      recipientId: 'p11',
      generation: 0,
      inviteeId: 'p11',
      status: 'absent',
      expiresOn: clubToday(),
    });

    const res = await h.request(`/api/notifications/reponse/${token}`);
    await h.flush();

    expect(res.status).toBe(204);
    expect(withdrawals()).toEqual(['coach-both', 'coach11']);
  });
});

describe('textes', () => {
  const body = {
    type: 'autre',
    title: 'Loto secret',
    teamIds: ['t-u11', 't-u13'],
    roles: ['officiel'],
    startsAt: STARTS_AT,
    endsAt: '2027-01-30T11:00',
    meetingAt: null,
    location: 'Gymnase',
    notes: null,
  };
  const forbidden = /match|entraînement|loto|officiel/i;

  it('ni « match », ni « entraînement », ni titre, ni rôle', async () => {
    seed();

    await withdraw('p11');
    await call('bureau', '/api/events/e1', 'PUT', body);
    await call('bureau', '/api/events/e1', 'DELETE');

    const notifications = sent();
    expect(new Set(notifications.map((n) => n.type))).toEqual(
      new Set(['desistement', 'evenement-modifie', 'evenement-annule']),
    );
    for (const n of notifications) {
      expect(`${n.title} ${n.body}`).not.toMatch(forbidden);
      expect(n.body).toContain(`Évènement U11, U13 · `);
    }
  });

  it('sans équipe, aucune équipe n’est citée', async () => {
    seed({ teams: [] });

    await call('bureau', '/api/events/e1', 'DELETE');

    expect(sent().map((n) => n.body)).toEqual([
      `Évènement · ${DATE} — il n’aura pas lieu.`,
      `Évènement · ${DATE} — il n’aura pas lieu.`,
    ]);
  });

  it('la référence d’avant modification donne les anciennes équipes', async () => {
    seed({ roles: [] });

    await call('bureau', '/api/events/e1', 'PUT', {
      ...body,
      teamIds: ['t-u11'],
      roles: [],
    });

    expect(
      sent()
        .filter((n) => n.type === 'convocation-retiree')
        .map((n) => n.body),
    ).toEqual([
      `Évènement U11, U13 · ${DATE} — vous n’êtes plus convoqué.`,
      `Évènement U11, U13 · ${DATE} — vous n’êtes plus convoqué.`,
    ]);
  });
});

describe('rôle « Parent » invité', () => {
  beforeEach(() => {
    h.seed.account({ id: 'father', roles: ['parent'] });
    h.seed.subscription('father');
    h.seed.account({ id: 'mother', roles: ['parent'] });
    h.seed.subscription('mother');
    // The child of `father` is not invited: no team is.
    h.seed.account({
      id: 'kid',
      roles: ['joueur'],
      played: ['t-u13'],
      email: null,
      birthDate: '2016-01-01',
    });
    h.seed.link('kid', 'father');
  });

  const recipients = (type: string) =>
    sent()
      .filter((n) => n.type === type)
      .map((n) => n.userId)
      .sort();

  const pass = (now: string) =>
    runAttendancePass(h.env, { now: new Date(now), drain: false });

  it('convocation au lancement, puis relance à qui n’a pas répondu', async () => {
    seed({ teams: [], roles: ['parent'], launchedAt: null });

    await pass(NOW);

    expect(recipients('convocation')).toEqual(['father', 'mother']);
    await answer('mother', 'mother', 'present');
    h.db.exec('DELETE FROM sent');

    await pass('2027-01-29T10:00:00Z');

    expect(sent().map((n) => n.userId)).toEqual(['father']);
  });

  it('ajouter le rôle à un « Autre » lancé convoque les parents', async () => {
    seed();

    const res = await call('bureau', '/api/events/e1', 'PUT', {
      type: 'autre',
      title: 'Loto secret',
      teamIds: ['t-u11', 't-u13'],
      roles: ['officiel', 'parent'],
      startsAt: STARTS_AT,
      endsAt: '2027-01-30T11:00',
      meetingAt: null,
      location: null,
      notes: null,
    });

    expect(res.status).toBe(200);
    expect(recipients('convocation')).toEqual(['father', 'mother']);
  });

  it('le désistement d’un parent invité par son seul rôle prévient le bureau', async () => {
    seed({ teams: [], roles: ['parent'] });

    await withdraw('father');

    expect(withdrawals()).toEqual(['bureau', 'bureau2']);
  });
});

describe('convocation à la pose automatique du rôle « Parent »', () => {
  const convened = () => sent().map((n) => n.userId);

  beforeEach(() => {
    seed({ teams: [], roles: ['parent'] });
    h.seed.account({ id: 'dad' });
    h.seed.subscription('dad');
  });

  const rolesOf = (id: string) =>
    h.db
      .prepare('SELECT role FROM user_roles WHERE user_id = ?')
      .all(id)
      .map((r) => r['role']);
  const saveKid = (roles: string[]) =>
    call('bureau', '/api/users/kid', 'PUT', {
      firstName: 'Lola',
      lastName: 'Etcheverry',
      birthDate: '2018-05-01',
      licenceNumber: null,
      teamIds: [],
      roles,
    });
  const linkedKid = () => {
    h.seed.account({ id: 'kid', email: null, birthDate: '2018-05-01' });
    h.seed.link('kid', 'dad');
  };

  it('créer un enfant ne donne pas le rôle et ne convoque pas', async () => {
    const res = await call('dad', '/api/profil/enfants', 'POST', {
      firstName: 'Lola',
      lastName: 'Etcheverry',
      birthDate: '2018-05-01',
    });

    expect(res.status).toBe(201);
    expect(rolesOf('dad')).toEqual([]);
    expect(convened()).not.toContain('dad');
  });

  it('poser un rôle sur l’enfant donne « Parent » au parent, convoqué une seule fois', async () => {
    linkedKid();

    expect((await saveKid(['joueur'])).status).toBe(200);
    expect(rolesOf('dad')).toEqual(['parent']);
    expect(convened()).toEqual(['dad']);

    expect((await saveKid(['joueur'])).status).toBe(200);
    expect(convened()).toEqual(['dad']);
  });

  it('enregistrer l’enfant sans nouveau rôle ne repose pas le rôle retiré', async () => {
    linkedKid();
    await saveKid(['joueur']);
    h.db.exec("DELETE FROM user_roles WHERE user_id = 'dad'");

    expect((await saveKid(['joueur'])).status).toBe(200);
    expect(rolesOf('dad')).toEqual([]);

    expect((await saveKid(['joueur', 'officiel'])).status).toBe(200);
    expect(rolesOf('dad')).toEqual(['parent']);
  });

  it('un enfant majeur avec accès ne donne pas le rôle', async () => {
    h.seed.account({ id: 'kid', birthDate: '2000-05-01' });
    h.seed.link('kid', 'dad');

    const res = await call('bureau', '/api/users/kid', 'PUT', {
      firstName: 'Lola',
      lastName: 'Etcheverry',
      birthDate: '2000-05-01',
      licenceNumber: null,
      teamIds: [],
      roles: ['joueur'],
    });

    expect(res.status).toBe(200);
    expect(rolesOf('dad')).toEqual([]);
  });

  it('le parent relié par le bureau est convoqué, une seule fois', async () => {
    h.seed.account({
      id: 'kid',
      roles: ['joueur'],
      email: null,
      birthDate: '2018-05-01',
    });
    const link = () => call('bureau', '/api/users/kid/parents/dad', 'PUT');

    expect((await link()).status).toBe(200);
    expect(convened()).toEqual(['dad']);

    expect((await link()).status).toBe(200);
    expect(convened()).toEqual(['dad']);
  });
});
