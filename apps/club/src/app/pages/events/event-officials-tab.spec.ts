import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { provideHttpClient } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import {
  EMPTY_REQUIREMENT,
  type MatchEventDto,
  type MatchOfficialsDetailDto,
  type MatchOfficialsSummaryDto,
  type OfficialCandidateDto,
  plannedInvitation,
} from '@pumas/shared-contracts';
import { AuthService } from '../../core/auth/auth.service';
import { formatLockedAt } from '../../shared/officials/officials-display';
import { EventOfficialsTab } from './event-officials-tab';

const REQUIREMENT_LOCK_REASON =
  'Liste verrouillée : déverrouillez-la pour modifier le besoin.';

const REQ = {
  arbitre: { count: 2, minLevel: 1 },
  scoreur: { count: 1, minLevel: 1 },
};
const EVENT: MatchEventDto = {
  id: 'e1',
  teamId: 't2',
  type: 'match',
  title: 'Pumas U15 – Stade Nayais',
  startsAt: '2026-09-26T14:00',
  endsAt: '2026-09-26T16:00',
  meetingAt: '2026-09-26T13:15',
  location: 'Stade Jean Lacoste, terrain 1',
  notes: null,
  isPrivate: false,
  seriesId: null,
  invitation: plannedInvitation('2026-09-26T14:00'),
  officials: REQ,
  locked: false,
  lockedAt: null,
  officialsValidatedAt: '2026-09-01T10:00:00.000Z',
  officialsOpening: {
    leadDays: 0,
    openAt: null,
    openedAt: '2026-09-01T10:00:00.000Z',
  },
  createdAt: '',
  updatedAt: '',
};
const SUMMARY: MatchOfficialsSummaryDto = {
  requirement: REQ,
  locked: false,
  lockedAt: null,
  validated: true,
  opened: true,
  opening: null,
  staffing: 'insufficient',
  counts: {
    arbitre: { present: 1, retained: 0 },
    scoreur: { present: 0, retained: 0 },
  },
  mine: null,
};
const DETAIL: MatchOfficialsDetailDto = {
  ...SUMMARY,
  retained: { arbitre: [], scoreur: [] },
  admin: null,
};
const CANDIDATES: OfficialCandidateDto[] = [
  {
    userId: 'helene',
    firstName: 'Hélène',
    lastName: 'Bidart',
    diplomas: ['AF2_B'],
    eligiblePosts: ['arbitre'],
    response: { response: 'present', post: 'arbitre' },
    retained: false,
  },
  {
    userId: 'maite',
    firstName: 'Maïté',
    lastName: 'Duhau',
    diplomas: ['AF1'],
    eligiblePosts: ['arbitre'],
    response: null,
    retained: false,
  },
  {
    userId: 'thomas',
    firstName: 'Thomas',
    lastName: 'Sallenave',
    diplomas: ['SF1'],
    eligiblePosts: ['scoreur'],
    response: { response: 'absent' },
    retained: false,
  },
];

function setup(
  detail: MatchOfficialsDetailDto | null = DETAIL,
  event: MatchEventDto = EVENT,
  summary: MatchOfficialsSummaryDto = SUMMARY,
) {
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    imports: [EventOfficialsTab],
    providers: [
      provideHttpClient(),
      provideHttpClientTesting(),
      provideNoopAnimations(),
      {
        provide: AuthService,
        useValue: { currentUser: () => ({ id: 'me' }) },
      },
    ],
  });
  const fixture = TestBed.createComponent(EventOfficialsTab);
  fixture.componentRef.setInput('event', event);
  fixture.componentRef.setInput('summary', summary);
  const c = fixture.componentInstance;
  const summaries: MatchOfficialsSummaryDto[] = [];
  const outputs = { changed: 0, stale: 0 };
  c.summaryChange.subscribe((s) => summaries.push(s));
  c.changed.subscribe(() => outputs.changed++);
  c.stale.subscribe(() => outputs.stale++);
  const http = TestBed.inject(HttpTestingController);
  fixture.detectChanges();
  if (detail) {
    http.expectOne('/api/events/e1/officiels').flush({ officials: detail });
    fixture.detectChanges();
  }
  return {
    fixture,
    c,
    http,
    summaries,
    outputs,
    el: fixture.nativeElement as HTMLElement,
  };
}

describe('EventOfficialsTab — commun', () => {
  it('charge le détail à sa création ; affiche besoin et badge d’effectif', () => {
    const { el } = setup();
    expect(el.textContent).toContain('2 × AF1 mini');
    expect(el.querySelector('[data-testid="staffing"]')?.textContent).toContain(
      'Effectif insuffisant',
    );
  });

  it('compteurs sans noms avant verrouillage ; retenus et date de verrouillage une fois verrouillé', () => {
    const { el } = setup();
    expect(el.textContent).toContain('1 / 2');
    expect(el.querySelector('[data-testid="admin"]')).toBeNull();
    const locked = setup(
      {
        ...DETAIL,
        locked: true,
        lockedAt: '2026-09-22T16:42:00.000Z',
        retained: {
          arbitre: [{ userId: 'h', firstName: 'Hélène', lastName: 'Bidart' }],
          scoreur: [],
        },
      },
      { ...EVENT, locked: true },
    );
    expect(locked.el.textContent).toContain('Hélène Bidart');
    expect(locked.el.textContent).toContain('Verrouillé le 22/09');
  });

  it('un évènement devenu invisible signale stale', () => {
    const { http, outputs } = setup(null);
    http
      .expectOne('/api/events/e1/officiels')
      .flush(
        { error: { code: 'EVENT_NOT_FOUND', message: '' } },
        { status: 404, statusText: 'Not Found' },
      );
    expect(outputs.stale).toBe(1);
  });
});

describe('EventOfficialsTab — officiel', () => {
  const MINE = {
    eligiblePosts: ['arbitre', 'scoreur'] as ('arbitre' | 'scoreur')[],
    response: null,
    retained: false,
    canRespond: true,
  };

  it('l’onglet n’a plus de bloc de réponse', () => {
    const { el } = setup({ ...DETAIL, mine: MINE });
    for (const id of ['mine', 'post-choice', 'present', 'absent'])
      expect(el.querySelector(`[data-testid="${id}"]`)).toBeNull();
    expect(el.textContent).not.toContain('Je suis présent');
  });

  it('un officiel non admin garde le tableau du besoin et ses compteurs', () => {
    const { el } = setup({ ...DETAIL, mine: MINE });
    expect(el.querySelector('[data-testid="officials"] table')).not.toBeNull();
    expect(el.textContent).toContain('2 × AF1 mini');
    expect(el.querySelector('.cons__count')?.textContent).toContain('1 / 2');
    expect(el.querySelector('[data-testid="admin"]')).toBeNull();
  });
});

describe('EventOfficialsTab — sync et reload', () => {
  it('sync fusionne le résumé : compteurs à jour sans relire', () => {
    const { c, http, el, fixture, summaries } = setup();
    expect(el.querySelector('.cons__count')?.textContent).toContain('1 / 2');
    const next: MatchOfficialsSummaryDto = {
      ...SUMMARY,
      counts: {
        arbitre: { present: 2, retained: 0 },
        scoreur: { present: 0, retained: 0 },
      },
    };
    c.sync(next);
    fixture.detectChanges();
    expect(el.querySelector('.cons__count')?.textContent).toContain('2 / 2');
    http.expectNone('/api/events/e1/officiels');
    expect(summaries.at(-1)?.counts.arbitre.present).toBe(2);
  });

  it('reload relit le détail', () => {
    const { c, http, el, fixture } = setup();
    c.reload();
    http.expectOne('/api/events/e1/officiels').flush({
      officials: {
        ...DETAIL,
        counts: {
          arbitre: { present: 2, retained: 0 },
          scoreur: { present: 0, retained: 0 },
        },
      },
    });
    fixture.detectChanges();
    expect(el.querySelector('.cons__count')?.textContent).toContain('2 / 2');
  });
});

describe('EventOfficialsTab — sync de sa propre réponse (admin officiels)', () => {
  type Mine = NonNullable<MatchOfficialsSummaryDto['mine']>;
  type Response = OfficialCandidateDto['response'];

  const REFEREE: Response = { response: 'present', post: 'arbitre' };
  const SCORER: Response = { response: 'present', post: 'scoreur' };
  const ABSENT: Response = { response: 'absent' };

  const mineOf = (
    response: Response,
    eligiblePosts: Mine['eligiblePosts'] = ['arbitre', 'scoreur'],
  ): Mine => ({ eligiblePosts, response, retained: false, canRespond: true });

  /** The signed-in admin's own candidate row, before the answer. */
  const me = (
    response: Response,
    eligiblePosts: Mine['eligiblePosts'] = ['arbitre', 'scoreur'],
  ): OfficialCandidateDto => ({
    userId: 'me',
    firstName: 'Camille',
    lastName: 'Zabalza',
    diplomas: ['AF1', 'SF1'],
    eligiblePosts,
    response,
    retained: false,
  });

  const open = (...candidates: OfficialCandidateDto[]) => {
    const s = setup({ ...DETAIL, admin: { candidates } });
    const block = (post: 0 | 1) =>
      s.el.querySelectorAll('[data-testid="admin"] .cons__post')[post];
    /** Own row under a post, `null` when not listed there. */
    const row = (post: 0 | 1) => {
      const found = Array.from(
        block(post).querySelectorAll('[data-testid="candidate"]'),
      ).find((r) => r.textContent?.includes('Zabalza'));
      if (!found) return null;
      const box = found.querySelector(
        'input[type="checkbox"]',
      ) as HTMLInputElement;
      return {
        answer: found.querySelector('.cons__answer')?.textContent?.trim(),
        disabled: box.disabled,
        checked: box.checked,
      };
    };
    const sync = (summary: MatchOfficialsSummaryDto) => {
      s.c.sync(summary);
      s.fixture.detectChanges();
    };
    const answer = (
      response: Response,
      eligiblePosts?: Mine['eligiblePosts'],
    ) => sync({ ...SUMMARY, mine: mineOf(response, eligiblePosts) });
    return { ...s, block, row, sync, answer };
  };

  it('sans réponse puis présent : « Présent », case cochable mais pas cochée', () => {
    const { row, answer, http } = open(me(null));
    expect(row(0)).toEqual({
      answer: 'Sans réponse',
      disabled: false,
      checked: false,
    });
    answer(REFEREE);
    expect(row(0)).toEqual({
      answer: 'Présent',
      disabled: false,
      checked: false,
    });
    http.expectNone('/api/events/e1/officiels');
  });

  it('présent puis absent : « Absent », case grisée', () => {
    const { row, answer } = open(me(REFEREE));
    answer(ABSENT);
    expect(row(0)).toEqual({
      answer: 'Absent',
      disabled: true,
      checked: false,
    });
  });

  it('changement de poste : « Présent en … » grisé sur l’ancien, cochable sur le nouveau', () => {
    const { row, answer } = open(me(REFEREE));
    answer(SCORER);
    expect(row(0)).toEqual({
      answer: 'Présent en scoreur',
      disabled: true,
      checked: false,
    });
    expect(row(1)).toEqual({
      answer: 'Présent',
      disabled: false,
      checked: false,
    });
  });

  it('présent sur un poste devenu inéligible puis absent : ligne retirée, « Aucun candidat »', () => {
    const { row, block, answer } = open(me(REFEREE, ['scoreur']));
    expect(row(0)).not.toBeNull();
    answer(ABSENT, ['scoreur']);
    expect(row(0)).toBeNull();
    expect(
      block(0).querySelector('[data-testid="no-candidate"]')?.textContent,
    ).toContain('Aucun candidat');
    expect(row(1)?.answer).toBe('Absent');
  });

  it('réponses successives : la dernière l’emporte', () => {
    const { row, answer } = open(me(null));
    answer(REFEREE);
    answer(ABSENT);
    answer(SCORER);
    expect(row(0)?.answer).toBe('Présent en scoreur');
    expect(row(1)?.answer).toBe('Présent');
  });

  it('les autres candidats ne changent pas', () => {
    const { el, answer } = open(...CANDIDATES, me(null));
    answer(ABSENT);
    const answers = Array.from(
      el.querySelectorAll('[data-testid="admin"] .cons__post'),
    ).map((b) =>
      Array.from(b.querySelectorAll('.cons__answer'), (a) =>
        a.textContent?.trim(),
      ),
    );
    expect(answers).toEqual([
      ['Présent', 'Sans réponse', 'Absent'],
      ['Absent', 'Absent'],
    ]);
  });

  it('sans le rôle officiel-admin : compteurs à jour, ni affectation ni requête', () => {
    const { c, el, http, fixture } = setup({
      ...DETAIL,
      mine: mineOf(null),
    });
    c.sync({
      ...SUMMARY,
      counts: {
        arbitre: { present: 2, retained: 0 },
        scoreur: { present: 0, retained: 0 },
      },
      mine: mineOf(REFEREE),
    });
    fixture.detectChanges();
    expect(el.querySelector('.cons__count')?.textContent).toContain('2 / 2');
    expect(el.querySelector('[data-testid="admin"]')).toBeNull();
    http.expectNone('/api/events/e1/officiels');
  });
  describe('cases cochées', () => {
    const counts = (s: { el: HTMLElement }) =>
      Array.from(
        s.el.querySelectorAll(
          '[data-testid="admin"] .cons__post .cons__row .cons__muted',
        ),
        (n) => n.textContent?.replace(/\s+/g, ' ').trim().split(' · ')[1],
      );
    const tick = (
      s: ReturnType<typeof open>,
      post: 'arbitre' | 'scoreur',
      id: string,
    ) => {
      s.c['toggleRetain'](post, id, true);
      s.fixture.detectChanges();
    };

    it('présent coché puis absent : décoché, « 0 retenu »', () => {
      const s = open(me(REFEREE));
      tick(s, 'arbitre', 'me');
      expect(counts(s)[0]).toBe('1 retenu');
      s.answer(ABSENT);
      expect(s.row(0)).toEqual({
        answer: 'Absent',
        disabled: true,
        checked: false,
      });
      expect(counts(s)[0]).toBe('0 retenu');
    });

    it('changement de poste : coche retirée et absente du verrouillage', () => {
      const s = open(me(REFEREE));
      tick(s, 'arbitre', 'me');
      s.answer(SCORER);
      expect(s.row(0)?.checked).toBe(false);
      expect(s.row(1)?.checked).toBe(false);
      expect(counts(s)).toEqual(['0 retenu', '0 retenu']);
      s.c.primaryAction()?.run();
      expect(
        s.http.expectOne('/api/events/e1/officiels/verrou').request.body,
      ).toEqual({ retained: { arbitre: [], scoreur: [] } });
    });

    it('les autres officiels retenables restent cochés', () => {
      const s = open(...CANDIDATES, me(REFEREE));
      tick(s, 'arbitre', 'helene');
      tick(s, 'arbitre', 'me');
      s.answer(ABSENT);
      expect(counts(s)[0]).toBe('1 retenu');
      s.c.primaryAction()?.run();
      expect(
        s.http.expectOne('/api/events/e1/officiels/verrou').request.body,
      ).toEqual({ retained: { arbitre: ['helene'], scoreur: [] } });
    });

    it('même réponse sur le même poste : la coche reste', () => {
      const s = open(me(REFEREE));
      tick(s, 'arbitre', 'me');
      s.answer(REFEREE);
      expect(s.row(0)?.checked).toBe(true);
    });

    it('sans réponse coché puis absent : décoché et absent du verrouillage', () => {
      const s = open(me(null));
      tick(s, 'arbitre', 'me');
      s.answer(ABSENT);
      expect(s.row(0)).toEqual({
        answer: 'Absent',
        disabled: true,
        checked: false,
      });
      expect(counts(s)).toEqual(['0 retenu', '0 retenu']);
      s.c.primaryAction()?.run();
      expect(
        s.http.expectOne('/api/events/e1/officiels/verrou').request.body,
      ).toEqual({ retained: { arbitre: [], scoreur: [] } });
    });

    it('sans réponse coché puis présent sur l’autre poste : décoché, le nouveau poste se libère', () => {
      const s = open(me(null));
      tick(s, 'arbitre', 'me');
      s.answer(SCORER);
      expect(s.row(0)?.checked).toBe(false);
      expect(s.row(1)).toEqual({
        answer: 'Présent',
        disabled: false,
        checked: false,
      });
      expect(counts(s)).toEqual(['0 retenu', '0 retenu']);
    });

    it('sans réponse coché puis présent sur ce poste : la coche reste', () => {
      const s = open(me(null));
      tick(s, 'arbitre', 'me');
      s.answer(REFEREE);
      expect(s.row(0)?.checked).toBe(true);
      expect(counts(s)[0]).toBe('1 retenu');
    });

    it('« Modifier le besoin » ouvert : le formulaire et la saisie restent', () => {
      const s = open(me(REFEREE));
      s.c.requirementAction()?.run();
      s.fixture.detectChanges();
      const typed = { ...REQ, arbitre: { count: 3, minLevel: 1 } };
      s.c['requirement'].setValue(typed);
      s.answer(ABSENT);
      expect(
        s.el.querySelector('[data-testid="requirement-form"]'),
      ).not.toBeNull();
      expect(s.c['requirement'].value).toEqual(typed);
    });
    describe('après « Modifier le besoin »', () => {
      /** Saves the requirement; the server answers with what it now serves. */
      const save = (
        s: ReturnType<typeof open>,
        requirement: typeof REQ,
        candidates: OfficialCandidateDto[],
      ) => {
        s.c.requirementAction()?.run();
        s.c['requirement'].setValue(requirement);
        s.c.primaryAction()?.run();
        s.http.expectOne('/api/events/e1/officiels/besoin').flush({
          event: EVENT,
          officials: { ...DETAIL, requirement, admin: { candidates } },
        });
        s.fixture.detectChanges();
      };
      const lockedBody = (s: ReturnType<typeof open>) => {
        s.c.primaryAction()?.run();
        return s.http.expectOne('/api/events/e1/officiels/verrou').request.body;
      };
      /** Present referee the new requirement no longer makes eligible. */
      const DROPPED = me(REFEREE, ['scoreur']);

      it('niveau minimum relevé : la personne devenue inéligible est décochée, les autres restent', () => {
        const s = open(...CANDIDATES, me(REFEREE));
        tick(s, 'arbitre', 'helene');
        tick(s, 'arbitre', 'me');
        save(s, { ...REQ, arbitre: { count: 2, minLevel: 2 } }, [
          ...CANDIDATES,
          DROPPED,
        ]);
        expect(s.row(0)).toEqual({
          answer: 'Présent',
          disabled: true,
          checked: false,
        });
        expect(counts(s)[0]).toBe('1 retenu');
        expect(lockedBody(s)).toEqual({
          retained: { arbitre: ['helene'], scoreur: [] },
        });
      });

      it('poste passé à 0 : la coche devenue invisible ne part pas au verrouillage', () => {
        const s = open(me(REFEREE));
        tick(s, 'arbitre', 'me');
        save(s, { ...REQ, arbitre: { count: 0, minLevel: 1 } }, [DROPPED]);
        expect(lockedBody(s)).toEqual({
          retained: { arbitre: [], scoreur: [] },
        });
      });

      it('personne toujours éligible : la coche reste', () => {
        const s = open(me(REFEREE));
        tick(s, 'arbitre', 'me');
        save(s, { ...REQ, arbitre: { count: 3, minLevel: 1 } }, [me(REFEREE)]);
        expect(s.row(0)?.checked).toBe(true);
        expect(counts(s)[0]).toBe('1 retenu');
      });
    });
  });
  describe('réponse donnée pendant le chargement', () => {
    const STALE: MatchOfficialsDetailDto = {
      ...DETAIL,
      mine: mineOf(null),
      admin: { candidates: [me(null)] },
    };
    const ANSWERED: MatchOfficialsSummaryDto = {
      ...SUMMARY,
      counts: {
        arbitre: { present: 2, retained: 0 },
        scoreur: { present: 0, retained: 0 },
      },
      mine: mineOf(REFEREE),
    };
    const URL = '/api/events/e1/officiels';
    const answerOf = (el: HTMLElement) =>
      el.querySelector('.cons__answer')?.textContent?.trim();

    it('une lecture arrivée après la réponse ne rétablit pas l’ancienne', () => {
      const { c, el, http, fixture, summaries } = setup(null);
      const load = http.expectOne(URL);
      c.sync(ANSWERED);
      load.flush({ officials: STALE });
      fixture.detectChanges();
      expect(answerOf(el)).toBe('Présent');
      expect(el.querySelector('.cons__count')?.textContent).toContain('2 / 2');
      expect(summaries.at(-1)).toEqual(ANSWERED);
      http.expectNone(URL);
    });

    it('pendant une relecture aussi', () => {
      const { c, el, http, fixture } = setup(STALE);
      c.reload();
      const load = http.expectOne(URL);
      c.sync(ANSWERED);
      load.flush({ officials: STALE });
      fixture.detectChanges();
      expect(answerOf(el)).toBe('Présent');
    });

    it('une liste verrouillée par un autre admin avant la lecture le reste', () => {
      const { c, el, http, fixture, summaries } = setup(null);
      const load = http.expectOne(URL);
      c.sync(ANSWERED);
      load.flush({
        officials: {
          ...STALE,
          locked: true,
          lockedAt: '2026-10-01T10:00:00Z',
          counts: {
            arbitre: { present: 1, retained: 1 },
            scoreur: { present: 0, retained: 0 },
          },
          mine: { ...mineOf(REFEREE), retained: true, canRespond: false },
        },
      });
      fixture.detectChanges();
      expect(c.primaryAction()?.testId).toBe('unlock');
      expect(summaries.at(-1)).toMatchObject({
        locked: true,
        lockedAt: '2026-10-01T10:00:00Z',
        counts: { arbitre: { present: 2, retained: 1 } },
        mine: { response: REFEREE, retained: true, canRespond: false },
      });
      expect(el.querySelector('[data-testid="admin"]')).toBeNull();
    });

    it.each([
      {
        title:
          'liste verrouillée entre-temps : effectif compté sur les retenus',
        read: { locked: true, lockedAt: '2026-10-01T10:00:00Z' },
      },
      {
        title: 'besoin abaissé entre-temps : effectif compté sur le besoin lu',
        read: {
          requirement: { ...REQ, scoreur: { ...REQ.scoreur, count: 0 } },
        },
      },
    ])('$title', ({ read }) => {
      const { c, el, http, fixture, summaries } = setup(null);
      const load = http.expectOne(URL);
      // The write was computed before the other admin's change.
      c.sync({ ...ANSWERED, staffing: 'insufficient' });
      load.flush({
        officials: {
          ...STALE,
          ...read,
          counts: {
            arbitre: { present: 2, retained: 2 },
            scoreur: { present: 0, retained: 1 },
          },
        },
      });
      fixture.detectChanges();
      expect(
        el.querySelector('[data-testid="staffing"]')?.textContent,
      ).toContain('Effectif complet');
      expect(summaries.at(-1)?.staffing).toBe('complete');
    });

    it.each([
      {
        title: 'un Présent qui couvre le besoin donne « Effectif complet »',
        response: REFEREE,
        present: { read: 1, written: 2 },
        expected: { staffing: 'complete', label: 'Effectif complet' },
      },
      {
        title: 'un Absent qui le découvre donne « Effectif insuffisant »',
        response: ABSENT,
        present: { read: 2, written: 1 },
        expected: { staffing: 'insufficient', label: 'Effectif insuffisant' },
      },
    ] as const)('$title', ({ response, present, expected }) => {
      const summaryWith = (arbitres: number): MatchOfficialsSummaryDto => ({
        ...SUMMARY,
        requirement: { ...REQ, scoreur: { ...REQ.scoreur, count: 0 } },
        staffing: arbitres >= 2 ? 'complete' : 'insufficient',
        counts: {
          arbitre: { present: arbitres, retained: 0 },
          scoreur: { present: 0, retained: 0 },
        },
      });
      const { c, el, http, fixture, summaries } = setup(null);
      const load = http.expectOne(URL);
      c.sync({ ...summaryWith(present.written), mine: mineOf(response) });
      load.flush({
        officials: {
          ...STALE,
          ...summaryWith(present.read),
          mine: mineOf(null),
        },
      });
      fixture.detectChanges();
      expect(
        el.querySelector('[data-testid="staffing"]')?.textContent,
      ).toContain(expected.label);
      expect(summaries.at(-1)?.staffing).toBe(expected.staffing);
    });

    it('une relecture ultérieure affiche ce que rend le serveur', () => {
      const { c, el, http, fixture } = setup(null);
      const load = http.expectOne(URL);
      c.sync(ANSWERED);
      load.flush({ officials: STALE });
      c.reload();
      http.expectOne(URL).flush({ officials: STALE });
      fixture.detectChanges();
      expect(answerOf(el)).toBe('Sans réponse');
      expect(el.querySelector('.cons__count')?.textContent).toContain('1 / 2');
    });
  });
});

describe('EventOfficialsTab — admin officiels', () => {
  const ADMIN: MatchOfficialsDetailDto = {
    ...DETAIL,
    admin: { candidates: CANDIDATES },
  };

  it('actions : Verrouiller la liste et Modifier le besoin, Déverrouiller une fois verrouillé', () => {
    const { c } = setup(ADMIN);
    expect(c.primaryAction()?.testId).toBe('lock');
    expect(c.primaryAction()?.label).toBe('Verrouiller la liste');
    expect(c.requirementAction()?.testId).toBe('edit-requirement');
    expect(c.requirementAction()?.label).toBe('Modifier le besoin');

    const locked = setup({ ...ADMIN, locked: true, lockedAt: 'x' });
    expect(locked.c.primaryAction()?.testId).toBe('unlock');
    expect(locked.c.primaryAction()?.label).toBe('Déverrouiller');
    expect(locked.c.primaryAction()?.disabledReason).toBeUndefined();
    expect(locked.c.requirementAction()?.disabledReason).toBe(
      REQUIREMENT_LOCK_REASON,
    );
  });

  it('pendant une opération, « Verrouiller la liste » et « Modifier le besoin » sont grisés sans raison', () => {
    const { c } = setup(ADMIN);
    c['busy'].set(true);
    for (const action of [c.primaryAction(), c.requirementAction()]) {
      expect(action?.disabled).toBe(true);
      expect(action?.disabledReason ?? null).toBeNull();
    }
  });

  it('candidats par poste avec case « Retenir » active sur les présents et les éligibles sans réponse ; compteur par poste ; Verrouiller envoie la sélection', () => {
    const { el, c, http, fixture } = setup(ADMIN);
    const admin = el.querySelector('[data-testid="admin"]')!;
    const rows = admin.querySelectorAll('[data-testid="candidate"]');
    expect(rows).toHaveLength(3);
    expect(rows[0].textContent).toContain('Bidart');
    expect(
      (rows[1].querySelector('input[type="checkbox"]') as HTMLInputElement)
        .disabled,
    ).toBe(false);
    expect(
      (rows[2].querySelector('input[type="checkbox"]') as HTMLInputElement)
        .disabled,
    ).toBe(true);
    const refereeCount = () =>
      admin
        .querySelector('.cons__post .cons__row .cons__muted')
        ?.textContent?.replace(/\s+/g, ' ')
        .trim();
    expect(refereeCount()).toBe('1 présent · 0 retenu');
    c['toggleRetain']('arbitre', 'helene', true);
    fixture.detectChanges();
    expect(refereeCount()).toBe('1 présent · 1 retenu');
    c.primaryAction()?.run();
    const req = http.expectOne('/api/events/e1/officiels/verrou');
    expect(req.request.method).toBe('PUT');
    expect(req.request.body).toEqual({
      retained: { arbitre: ['helene'], scoreur: [] },
    });
    req.flush({
      officials: {
        ...ADMIN,
        locked: true,
        lockedAt: '2026-09-22T16:42:00.000Z',
        retained: {
          arbitre: [
            { userId: 'helene', firstName: 'Hélène', lastName: 'Bidart' },
          ],
          scoreur: [],
        },
      },
    });
    fixture.detectChanges();
    expect(c.primaryAction()?.testId).toBe('unlock');
  });

  it('Déverrouiller envoie DELETE et revient en affectation ; VALIDATION_ERROR au verrouillage recharge le détail avec message', () => {
    const { el, c, http, fixture } = setup({
      ...ADMIN,
      locked: true,
      lockedAt: 'x',
    });
    c.primaryAction()?.run();
    const req = http.expectOne('/api/events/e1/officiels/verrou');
    expect(req.request.method).toBe('DELETE');
    req.flush({ officials: ADMIN });
    fixture.detectChanges();
    expect(c.primaryAction()?.testId).toBe('lock');
    c.primaryAction()?.run();
    http
      .expectOne('/api/events/e1/officiels/verrou')
      .flush(
        { error: { code: 'VALIDATION_ERROR', message: '' } },
        { status: 400, statusText: 'Bad' },
      );
    fixture.detectChanges();
    expect(el.querySelector('[data-testid="banner"]')?.textContent).toContain(
      'Un officiel retenu n’est plus présent',
    );
    expect(el.querySelector('[data-testid="banner"]')?.textContent).toContain(
      'vient de répondre autrement',
    );
    http.expectOne('/api/events/e1/officiels').flush({ officials: ADMIN });
  });

  const postBlocks = (el: HTMLElement) =>
    Array.from(el.querySelectorAll('[data-testid="admin"] .cons__post'));
  const textOf = (node: Element | null) =>
    node?.textContent?.replace(/\s+/g, ' ').trim();
  const rowsOf = (block: Element) =>
    block.querySelectorAll('[data-testid="candidate"]');
  const noCandidateOf = (block: Element) =>
    block.querySelector('[data-testid="no-candidate"]');
  const NOBODY_PRESENT: MatchOfficialsSummaryDto['counts'] = {
    arbitre: { present: 0, retained: 0 },
    scoreur: { present: 0, retained: 0 },
  };

  it('un poste sans candidat : « Aucun candidat » à la place de la liste, l’autre poste garde la sienne', () => {
    const { el, c } = setup({
      ...DETAIL,
      admin: {
        candidates: CANDIDATES.filter((x) =>
          x.eligiblePosts.includes('arbitre'),
        ),
      },
    });
    const [referees, scorers] = postBlocks(el);
    expect(textOf(noCandidateOf(scorers))).toBe('Aucun candidat');
    expect(scorers.querySelector('.cons__candidates')).toBeNull();
    expect(textOf(scorers)).toContain('Scoreurs — besoin 1 × SF1');
    expect(textOf(scorers)).toContain('0 présent · 0 retenu');
    expect(referees.querySelector('.cons__candidates')).not.toBeNull();
    expect(rowsOf(referees)).toHaveLength(2);
    expect(noCandidateOf(referees)).toBeNull();
    expect(c.primaryAction()?.testId).toBe('lock');
    expect(c.primaryAction()?.label).toBe('Verrouiller la liste');
    expect(c.primaryAction()?.disabled).toBeFalsy();
  });

  it('deux postes sans candidat : la mention sous chacun', () => {
    const { el } = setup({
      ...DETAIL,
      counts: NOBODY_PRESENT,
      admin: { candidates: [] },
    });
    const blocks = postBlocks(el);
    expect(blocks).toHaveLength(2);
    for (const block of blocks) {
      expect(textOf(noCandidateOf(block))).toBe('Aucun candidat');
      expect(block.querySelector('.cons__candidates')).toBeNull();
    }
  });

  it('candidats tous absents ou sans réponse : ils restent listés, sans mention', () => {
    const { el } = setup({
      ...DETAIL,
      counts: NOBODY_PRESENT,
      admin: {
        candidates: CANDIDATES.filter((x) => x.userId !== 'helene'),
      },
    });
    const blocks = postBlocks(el);
    expect(blocks).toHaveLength(2);
    for (const block of blocks) {
      expect(rowsOf(block)).toHaveLength(1);
      expect(noCandidateOf(block)).toBeNull();
    }
  });

  it('poste non demandé : ni titre ni mention dans « Affectation »', () => {
    const { el } = setup({
      ...DETAIL,
      requirement: { ...REQ, scoreur: EMPTY_REQUIREMENT.scoreur },
      admin: {
        candidates: CANDIDATES.filter((x) =>
          x.eligiblePosts.includes('arbitre'),
        ),
      },
    });
    const admin = el.querySelector('[data-testid="admin"]')!;
    expect(postBlocks(el)).toHaveLength(1);
    expect(textOf(admin)).not.toContain('Scoreurs');
    expect(textOf(admin)).not.toContain('Aucun candidat');
  });
});

const PENDING_EVENT: MatchEventDto = { ...EVENT, officialsValidatedAt: null };
const PENDING_SUMMARY: MatchOfficialsSummaryDto = {
  ...SUMMARY,
  validated: false,
  opened: false,
  opening: null,
};
const PENDING_DETAIL: MatchOfficialsDetailDto = {
  ...DETAIL,
  validated: false,
  opened: false,
  opening: null,
  admin: { candidates: [] },
};
const VALIDATED_ADMIN_DETAIL: MatchOfficialsDetailDto = {
  ...DETAIL,
  admin: { candidates: CANDIDATES },
};

describe('EventOfficialsTab — retenir un officiel sans réponse', () => {
  const candidate = (
    userId: string,
    lastName: string,
    eligiblePosts: OfficialCandidateDto['eligiblePosts'],
    response: OfficialCandidateDto['response'],
  ): OfficialCandidateDto => ({
    userId,
    firstName: 'X',
    lastName,
    diplomas: [],
    eligiblePosts,
    response,
    retained: false,
  });
  const BOTH: MatchOfficialsDetailDto = {
    ...DETAIL,
    admin: {
      candidates: [
        candidate('both', 'Arrieta', ['arbitre', 'scoreur'], null),
        candidate('here', 'Bidart', ['arbitre', 'scoreur'], {
          response: 'present',
          post: 'arbitre',
        }),
        candidate('gone', 'Casaux', ['arbitre', 'scoreur'], {
          response: 'absent',
        }),
      ],
    },
  };

  /** Rows of one post, in candidate order: Arrieta, Bidart, Casaux. */
  function view(el: HTMLElement) {
    const block = (post: number) =>
      el.querySelectorAll('[data-testid="admin"] .cons__post')[post];
    const row = (post: number, i: number) =>
      block(post).querySelectorAll('[data-testid="candidate"]')[i];
    const text = (node: Element | null) =>
      node?.textContent?.replace(/\s+/g, ' ').trim();
    return {
      box: (post: number, i: number) =>
        row(post, i).querySelector(
          'input[type="checkbox"]',
        ) as HTMLInputElement,
      answer: (post: number, i: number) =>
        text(row(post, i).querySelector('.cons__answer')),
      count: (post: number) =>
        text(block(post).querySelector('.cons__row .cons__muted')),
    };
  }
  const REFEREES = 0;
  const SCORERS = 1;

  it('sans réponse coché : « retenu » augmente, « présent » et la réponse ne bougent pas, la requête porte son id', () => {
    const { el, c, http, fixture } = setup(BOTH);
    const v = view(el);
    v.box(REFEREES, 0).click();
    fixture.detectChanges();
    expect(v.count(REFEREES)).toBe('1 présent · 1 retenu');
    expect(v.answer(REFEREES, 0)).toBe('Sans réponse');
    c.primaryAction()?.run();
    const req = http.expectOne('/api/events/e1/officiels/verrou');
    expect(req.request.body).toEqual({
      retained: { arbitre: ['both'], scoreur: [] },
    });
  });

  it('absent : case désactivée sur tous les postes ; présent : cochable sur son seul poste', () => {
    const v = view(setup(BOTH).el);
    expect(v.box(REFEREES, 2).disabled).toBe(true);
    expect(v.box(SCORERS, 2).disabled).toBe(true);
    expect(v.box(REFEREES, 1).disabled).toBe(false);
    expect(v.box(SCORERS, 1).disabled).toBe(true);
    expect(v.answer(SCORERS, 1)).toBe('Présent en arbitre');
  });

  it('éligible aux deux postes : coché sur l’un, grisé « Retenu en … » sur l’autre ; décoché, les deux se libèrent', () => {
    const { el, fixture } = setup(BOTH);
    const v = view(el);
    for (const [mine, other, label] of [
      [REFEREES, SCORERS, 'Retenu en arbitre'],
      [SCORERS, REFEREES, 'Retenu en scoreur'],
    ] as const) {
      v.box(mine, 0).click();
      fixture.detectChanges();
      expect(v.box(other, 0).disabled).toBe(true);
      expect(v.answer(other, 0)).toBe(label);
      expect(v.answer(mine, 0)).toBe('Sans réponse');
      v.box(mine, 0).click();
      fixture.detectChanges();
      expect(v.box(REFEREES, 0).disabled).toBe(false);
      expect(v.box(SCORERS, 0).disabled).toBe(false);
      expect(v.answer(other, 0)).toBe('Sans réponse');
    }
  });

  it('refus du verrouillage : bandeau, rechargement, sélection vidée', () => {
    const { el, c, http, fixture } = setup(BOTH);
    const v = view(el);
    v.box(REFEREES, 0).click();
    fixture.detectChanges();
    expect(v.box(REFEREES, 0).checked).toBe(true);
    c.primaryAction()?.run();
    http
      .expectOne('/api/events/e1/officiels/verrou')
      .flush(
        { error: { code: 'VALIDATION_ERROR', message: '' } },
        { status: 400, statusText: 'Bad' },
      );
    http.expectOne('/api/events/e1/officiels').flush({ officials: BOTH });
    fixture.detectChanges();
    expect(el.querySelector('[data-testid="banner"]')?.textContent).toContain(
      'Verrouillage refusé',
    );
    expect(view(el).box(REFEREES, 0).checked).toBe(false);
    expect(view(el).count(REFEREES)).toBe('1 présent · 0 retenu');
  });

  it('besoin d’un poste ramené à 0 : sa sélection est retirée et la ligne de l’autre poste se libère', () => {
    const { el, c, http, fixture } = setup(BOTH);
    view(el).box(SCORERS, 0).click();
    fixture.detectChanges();
    c.requirementAction()?.run();
    fixture.detectChanges();
    c.primaryAction()?.run();
    http.expectOne('/api/events/e1/officiels/besoin').flush({
      officials: {
        ...BOTH,
        requirement: { ...REQ, scoreur: EMPTY_REQUIREMENT.scoreur },
        admin: {
          candidates: BOTH.admin!.candidates.map((x) => ({
            ...x,
            eligiblePosts: ['arbitre'],
          })),
        },
      },
    });
    fixture.detectChanges();
    expect(view(el).box(REFEREES, 0).disabled).toBe(false);
    expect(view(el).answer(REFEREES, 0)).toBe('Sans réponse');
    c.primaryAction()?.run();
    expect(
      http.expectOne('/api/events/e1/officiels/verrou').request.body,
    ).toEqual({ retained: { arbitre: [], scoreur: [] } });
  });
});

describe('volet officiels à valider (DF-010)', () => {
  it('éditeur : bandeau « Officiels à valider », pas de ligne d’effectif, pas de formulaire', () => {
    const { el } = setup(
      { ...PENDING_DETAIL, admin: null },
      PENDING_EVENT,
      PENDING_SUMMARY,
    );
    expect(
      el.querySelector('[data-testid="pending-banner"]')?.textContent,
    ).toContain('Officiels à valider');
    expect(el.querySelector('[data-testid="staffing"]')).toBeNull();
    expect(el.querySelector('[data-testid="requirement-form"]')).toBeNull();
  });

  it('officiel-admin : formulaire pré-rempli, « Valider le besoin » → PUT …/officiels/besoin, fenêtre validée, changement signalé', () => {
    const { el, c, http, fixture, outputs } = setup(
      PENDING_DETAIL,
      PENDING_EVENT,
      PENDING_SUMMARY,
    );
    expect(el.querySelector('[data-testid="requirement-form"]')).not.toBeNull();
    // While pending, no lock action: the bar validates the requirement.
    expect(c.primaryAction()?.testId).toBe('validate-requirement');
    expect(c.requirementAction()).toBeNull();
    c.primaryAction()?.run();
    const req = http.expectOne('/api/events/e1/officiels/besoin');
    expect(req.request.method).toBe('PUT');
    expect(req.request.body).toEqual({ officials: REQ });
    req.flush({
      event: { ...PENDING_EVENT, officialsValidatedAt: '2026-09-21T10:00:00Z' },
      officials: VALIDATED_ADMIN_DETAIL,
    });
    fixture.detectChanges();
    expect(el.querySelector('[data-testid="pending-banner"]')).toBeNull();
    expect(el.querySelector('[data-testid="requirement-form"]')).toBeNull();
    expect(c.primaryAction()?.testId).toBe('lock');
    expect(outputs.changed).toBe(1);
  });

  it('officiel-admin, match validé : « Modifier le besoin » ouvre le formulaire, « Enregistrer » envoie, « Annuler » referme ; désactivé si verrouillé', () => {
    const { el, c, http, fixture } = setup(VALIDATED_ADMIN_DETAIL);
    expect(c.requirementAction()?.disabled).toBe(false);
    c.requirementAction()?.run();
    fixture.detectChanges();
    expect(el.querySelector('[data-testid="requirement-form"]')).not.toBeNull();
    // While editing, the action leaves the bar.
    expect(c.requirementAction()).toBeNull();
    c.cancelAction()?.run();
    fixture.detectChanges();
    expect(el.querySelector('[data-testid="requirement-form"]')).toBeNull();
    c.requirementAction()?.run();
    fixture.detectChanges();
    c.primaryAction()?.run();
    http
      .expectOne('/api/events/e1/officiels/besoin')
      .flush({ event: EVENT, officials: VALIDATED_ADMIN_DETAIL });
    fixture.detectChanges();
    expect(el.querySelector('[data-testid="requirement-form"]')).toBeNull();

    const locked = setup({
      ...VALIDATED_ADMIN_DETAIL,
      locked: true,
      lockedAt: '2026-09-20T10:00:00.000Z',
    });
    expect(locked.c.requirementAction()?.disabledReason).toBe(
      REQUIREMENT_LOCK_REASON,
    );
  });

  it('erreurs mappées : OFFICIALS_NOT_VALIDATED sur le verrou, MATCH_LOCKED sur la validation', () => {
    const { el, c, http, fixture } = setup(
      PENDING_DETAIL,
      PENDING_EVENT,
      PENDING_SUMMARY,
    );
    c.primaryAction()?.run();
    http
      .expectOne('/api/events/e1/officiels/besoin')
      .flush(
        { error: { code: 'MATCH_LOCKED' } },
        { status: 409, statusText: 'Conflict' },
      );
    http
      .expectOne('/api/events/e1/officiels')
      .flush({ officials: PENDING_DETAIL });
    fixture.detectChanges();
    expect(el.querySelector('[data-testid="banner"]')?.textContent).toContain(
      'arrêtée',
    );

    const v = setup(VALIDATED_ADMIN_DETAIL);
    v.c.primaryAction()?.run();
    v.http
      .expectOne('/api/events/e1/officiels/verrou')
      .flush(
        { error: { code: 'OFFICIALS_NOT_VALIDATED' } },
        { status: 409, statusText: 'Conflict' },
      );
    v.http
      .expectOne('/api/events/e1/officiels')
      .flush({ officials: PENDING_DETAIL });
    v.fixture.detectChanges();
    expect(v.el.querySelector('[data-testid="banner"]')?.textContent).toContain(
      'Validez d’abord le besoin',
    );
  });

  it('besoin refusé (VALIDATION_ERROR) : message propre au besoin, pas celui du verrouillage', () => {
    const { el, c, http, fixture } = setup(
      PENDING_DETAIL,
      PENDING_EVENT,
      PENDING_SUMMARY,
    );
    c.primaryAction()?.run();
    http
      .expectOne('/api/events/e1/officiels/besoin')
      .flush(
        { error: { code: 'VALIDATION_ERROR', message: '' } },
        { status: 400, statusText: 'Bad' },
      );
    http
      .expectOne('/api/events/e1/officiels')
      .flush({ officials: PENDING_DETAIL });
    fixture.detectChanges();
    const banner = el.querySelector('[data-testid="banner"]')?.textContent;
    expect(banner).toContain('Besoin invalide');
    expect(banner).toContain('nombre et le niveau minimum');
    expect(banner).not.toContain('Un officiel retenu');
  });

  it('échec de la validation : le formulaire d’édition ne se rouvre pas après déverrouillage', () => {
    const { el, c, http, fixture } = setup(VALIDATED_ADMIN_DETAIL);
    c.requirementAction()?.run();
    fixture.detectChanges();
    c.primaryAction()?.run();
    http
      .expectOne('/api/events/e1/officiels/besoin')
      .flush(
        { error: { code: 'MATCH_LOCKED' } },
        { status: 409, statusText: 'Conflict' },
      );
    http.expectOne('/api/events/e1/officiels').flush({
      officials: {
        ...VALIDATED_ADMIN_DETAIL,
        locked: true,
        lockedAt: '2026-09-20T10:00:00.000Z',
      },
    });
    fixture.detectChanges();
    expect(c.primaryAction()?.testId).toBe('unlock');
    c.primaryAction()?.run();
    http
      .expectOne('/api/events/e1/officiels/verrou')
      .flush({ officials: VALIDATED_ADMIN_DETAIL });
    fixture.detectChanges();
    expect(el.querySelector('[data-testid="requirement-form"]')).toBeNull();
  });
});

const EMPTY_ADMIN_DETAIL: MatchOfficialsDetailDto = {
  ...DETAIL,
  validated: true,
  opened: true,
  opening: null,
  requirement: EMPTY_REQUIREMENT,
  staffing: 'none',
  locked: false,
  admin: { candidates: CANDIDATES },
};
const EMPTY_EVENT: MatchEventDto = { ...EVENT, officials: EMPTY_REQUIREMENT };
const EMPTY_SUMMARY: MatchOfficialsSummaryDto = {
  ...SUMMARY,
  requirement: EMPTY_REQUIREMENT,
  staffing: 'none',
};

describe('EventOfficialsTab — besoin vide et actions de la barre', () => {
  it('admin, besoin validé vide : « Aucun officiel requis » remplace le tableau ; ni affectation, ni verrou', () => {
    const { el, c } = setup(EMPTY_ADMIN_DETAIL, EMPTY_EVENT, EMPTY_SUMMARY);
    expect(
      el.querySelector('[data-testid="none-required"]')?.textContent?.trim(),
    ).toBe('Aucun officiel requis');
    expect(el.querySelector('table')).toBeNull();
    expect(el.querySelector('[data-testid="admin"]')).toBeNull();
    expect(c.primaryAction()).toBeNull();
    expect(c.requirementAction()?.testId).toBe('edit-requirement');
  });

  it('admin, besoin vide déjà verrouillé : « Déverrouiller » reste l’action principale', () => {
    const { el, c } = setup(
      {
        ...EMPTY_ADMIN_DETAIL,
        locked: true,
        lockedAt: '2026-09-20T10:00:00.000Z',
      },
      { ...EMPTY_EVENT, locked: true },
      { ...EMPTY_SUMMARY, locked: true },
    );
    expect(c.primaryAction()?.testId).toBe('unlock');
    expect(
      el.querySelector('[data-testid="officials"] h3')?.textContent?.trim(),
    ).toBe('Besoin en officiels');
    expect(
      el.querySelector('[data-testid="none-required"]')?.textContent?.trim(),
    ).toBe('Aucun officiel requis');
    expect(el.querySelector('table')).toBeNull();
    expect(el.querySelector('[data-testid="admin"]')).toBeNull();
    expect(el.querySelector('[data-testid="locked-at"]')).not.toBeNull();
  });

  it('besoin à valider : « Valider le besoin » en principal, sans Annuler, aucun bouton dans le contenu', () => {
    const { el, c } = setup(PENDING_DETAIL, PENDING_EVENT, PENDING_SUMMARY);
    expect(c.primaryAction()?.label).toBe('Valider le besoin');
    expect(c.cancelAction()).toBeNull();
    expect(el.querySelector('[data-testid="requirement-form"]')).not.toBeNull();
    expect(
      el.querySelector('[data-testid="requirement-form"] button'),
    ).toBeNull();
  });

  it('modification d’un besoin validé : « Enregistrer » en principal et Annuler ; pas de verrou pendant l’édition', () => {
    const { el, c, fixture } = setup(VALIDATED_ADMIN_DETAIL);
    c.requirementAction()?.run();
    fixture.detectChanges();
    expect(c.primaryAction()?.label).toBe('Enregistrer');
    expect(c.primaryAction()?.testId).toBe('validate-requirement');
    expect(c.cancelAction()?.testId).toBe('cancel-requirement');
    c.cancelAction()?.run();
    fixture.detectChanges();
    expect(el.querySelector('[data-testid="requirement-form"]')).toBeNull();
    expect(c.primaryAction()?.testId).toBe('lock');
  });

  it('valider le besoin à 0 et 0 mène à « Aucun officiel requis »', () => {
    const { el, c, http, fixture } = setup(
      PENDING_DETAIL,
      PENDING_EVENT,
      PENDING_SUMMARY,
    );
    c['requirement'].setValue(EMPTY_REQUIREMENT);
    c.primaryAction()?.run();
    const req = http.expectOne('/api/events/e1/officiels/besoin');
    expect(req.request.body).toEqual({ officials: EMPTY_REQUIREMENT });
    req.flush({
      event: { ...EMPTY_EVENT, officialsValidatedAt: '2026-09-21T10:00:00Z' },
      officials: EMPTY_ADMIN_DETAIL,
    });
    fixture.detectChanges();
    expect(el.querySelector('[data-testid="none-required"]')).not.toBeNull();
    expect(c.primaryAction()).toBeNull();
  });

  it('un refus NO_OFFICIALS_REQUIRED recharge le détail sans bandeau', () => {
    const { el, c, http, fixture } = setup(VALIDATED_ADMIN_DETAIL);
    c.primaryAction()?.run();
    http
      .expectOne('/api/events/e1/officiels/verrou')
      .flush(
        { error: { code: 'NO_OFFICIALS_REQUIRED', message: '' } },
        { status: 409, statusText: 'Conflict' },
      );
    http
      .expectOne('/api/events/e1/officiels')
      .flush({ officials: EMPTY_ADMIN_DETAIL });
    fixture.detectChanges();
    expect(el.querySelector('[data-testid="banner"]')).toBeNull();
    expect(el.querySelector('[data-testid="none-required"]')).not.toBeNull();
  });

  it('phrases d’aide retirées', () => {
    const removed = [
      'Ajustez le besoin',
      'attend la validation',
      'réponses des officiels sont en cours',
      'ne tient qu',
      'Au déverrouillage',
      'Les réponses sont figées',
    ];
    const lockedAt = '2026-09-22T16:42:00.000Z';
    const screens = [
      setup(PENDING_DETAIL, PENDING_EVENT, PENDING_SUMMARY),
      setup({ ...PENDING_DETAIL, admin: null }, PENDING_EVENT, PENDING_SUMMARY),
      setup(DETAIL),
      setup(VALIDATED_ADMIN_DETAIL),
      setup(
        { ...VALIDATED_ADMIN_DETAIL, locked: true, lockedAt },
        { ...EVENT, locked: true },
      ),
    ];
    for (const { el } of screens)
      for (const text of removed) expect(el.textContent).not.toContain(text);
    for (const { el } of screens.slice(0, 2)) {
      const banner = el.querySelector('[data-testid="pending-banner"]');
      expect(banner?.querySelector('mat-icon')).not.toBeNull();
      expect(banner?.textContent).toContain('Officiels à valider');
    }
    expect(
      screens[4].el
        .querySelector('[data-testid="locked-at"]')
        ?.textContent?.trim(),
    ).toBe(`Verrouillé le ${formatLockedAt(lockedAt)}.`);
  });
});

describe('EventOfficialsTab — ouverture aux officiels', () => {
  const START = '2027-02-20T14:00';
  const MATCH: MatchEventDto = {
    ...EVENT,
    title: 'Pumas – Toulouse',
    startsAt: START,
    endsAt: '2027-02-20T17:00',
  };
  const PLANNED = {
    leadDays: 15,
    openAt: '2027-02-05T14:00',
    openedAt: null,
  };
  const NOT_OPEN: MatchOfficialsDetailDto = {
    ...VALIDATED_ADMIN_DETAIL,
    opened: false,
    opening: PLANNED,
  };
  const OPEN: MatchOfficialsDetailDto = {
    ...VALIDATED_ADMIN_DETAIL,
    opening: { ...PLANNED, openedAt: '2026-12-28T09:00:00.000Z' },
  };
  const TO_VALIDATE: MatchOfficialsDetailDto = {
    ...PENDING_DETAIL,
    opening: PLANNED,
  };
  const BESOIN = '/api/events/e1/officiels/besoin';

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-28T09:00:00.000Z'));
  });
  afterEach(() => vi.useRealTimers());

  async function open(detail: MatchOfficialsDetailDto) {
    const s = setup(
      detail,
      MATCH,
      detail.validated ? SUMMARY : PENDING_SUMMARY,
    );
    const settle = async () => {
      s.fixture.detectChanges();
      await s.fixture.whenStable();
      s.fixture.detectChanges();
    };
    await settle();
    const q = (id: string) =>
      s.el.querySelector<HTMLElement>(`[data-testid="${id}"]`);
    const line = () =>
      q('opening-line')?.textContent?.replace(/\s+/g, ' ').trim() ?? null;
    const type = async (text: string) => {
      const input = q('opening-days') as HTMLInputElement;
      input.value = text;
      input.dispatchEvent(new Event('input'));
      await settle();
    };
    return { ...s, q, line, type, settle };
  }

  it('à valider : délai pré-rempli à 15 et date calculée ; la validation envoie le délai', async () => {
    const { c, q, http } = await open(TO_VALIDATE);
    expect((q('opening-days') as HTMLInputElement).value).toBe('15');
    expect(q('opening-now')).not.toBeNull();
    expect(q('opening-hint')?.textContent).toContain(
      'Ouverture le ven. 5 févr. à 14:00',
    );
    c.primaryAction()?.run();
    expect(http.expectOne(BESOIN).request.body).toEqual({
      officials: REQ,
      officialsLeadDays: 15,
    });
  });

  it('délai hors bornes : validation bloquée', async () => {
    const { c, q, type } = await open(TO_VALIDATE);
    await type('400');
    expect(q('opening-error')?.textContent).toContain('Entre 1 et 365 jours.');
    expect(c.primaryAction()?.disabled).toBe(true);
    await type('30');
    expect(c.primaryAction()?.disabled).toBe(false);
  });

  it('validé, pas encore ouvert : date et délai, « Ouvrir maintenant », menu « … et l’ouverture » ; le formulaire reprend le délai', async () => {
    const { c, q, line, http, settle } = await open({
      ...NOT_OPEN,
      opening: { ...PLANNED, leadDays: 30, openAt: '2027-01-21T14:00' },
    });
    expect(line()).toBe(
      'event Ouverture le jeu. 21 janv. à 14:00 · 30 jours avant',
    );
    expect(q('open-now')?.textContent).toContain('Ouvrir maintenant');
    expect(c.requirementAction()?.label).toBe(
      'Modifier le besoin et l’ouverture',
    );
    c.requirementAction()?.run();
    await settle();
    expect((q('opening-days') as HTMLInputElement).value).toBe('30');
    expect(q('open-now')).toBeNull();
    c.primaryAction()?.run();
    expect(http.expectOne(BESOIN).request.body).toEqual({
      officials: REQ,
      officialsLeadDays: 30,
    });
  });

  it('verrouillé avant l’ouverture : date en lecture seule, sans bouton', async () => {
    const { q, line } = await open({ ...NOT_OPEN, locked: true });
    expect(line()).toContain('Ouverture le ven. 5 févr. à 14:00');
    expect(q('open-now')).toBeNull();
  });

  it('verrouillé avant l’ouverture : la date attend le déverrouillage', async () => {
    const { line } = await open({ ...NOT_OPEN, locked: true });
    expect(line()).toBe(
      'event Ouverture le ven. 5 févr. à 14:00 · 15 jours avant · en attente du déverrouillage',
    );
  });

  it('date d’ouverture passée sans ouverture (verrou) : aucune date annoncée', async () => {
    const { q } = await open({
      ...NOT_OPEN,
      locked: true,
      opening: { ...PLANNED, openAt: '2026-12-01T14:00' },
    });
    expect(q('opening')).toBeNull();
  });

  it('ouvert : « Ouvert aux officiels depuis le … » remplace les réglages, et le délai n’est plus envoyé', async () => {
    const { c, q, line, http, settle } = await open(OPEN);
    expect(line()).toContain(
      'Ouvert aux officiels depuis le lun. 28 déc. à 10:00',
    );
    expect(q('open-now')).toBeNull();
    expect(c.requirementAction()?.label).toBe('Modifier le besoin');
    c.requirementAction()?.run();
    await settle();
    expect(q('opening-days')).toBeNull();
    expect(line()).toContain('Ouvert aux officiels depuis le');
    c.primaryAction()?.run();
    expect(http.expectOne(BESOIN).request.body).toEqual({ officials: REQ });
  });

  it('besoin validé vide : pas de section « Ouverture », le délai reste réglable par le menu', async () => {
    const { c, q, settle } = await open({
      ...NOT_OPEN,
      requirement: EMPTY_REQUIREMENT,
    });
    expect(q('opening')).toBeNull();
    c.requirementAction()?.run();
    await settle();
    expect(q('opening-days')).not.toBeNull();
  });

  it('sans le rôle officiel-admin : rien sur l’ouverture', async () => {
    const { q } = await open({
      ...DETAIL,
      opened: false,
      opening: null,
    });
    expect(q('opening')).toBeNull();
    expect(q('open-now')).toBeNull();
  });

  it('« Ouvrir maintenant » : confirmation, puis envoi du besoin affiché avec un délai 0', async () => {
    const { q, http, line, outputs, settle } = await open(NOT_OPEN);
    q('open-now')?.click();
    await settle();
    const dialog = document.querySelector('app-confirm-dialog') as HTMLElement;
    const shown = dialog.textContent?.replace(/\s+/g, ' ') ?? '';
    expect(shown).toContain('Ouvrir aux officiels maintenant ?');
    expect(shown).toContain('Pumas – Toulouse');
    expect(shown).toContain('Samedi 20 février · 14:00 → 17:00');
    expect(shown).toContain(
      'Les officiels éligibles reçoivent « Match à pourvoir ». Un match ouvert ne se referme pas.',
    );
    http.expectNone(BESOIN);
    dialog.querySelector<HTMLElement>('[data-testid="confirm"]')?.click();
    const call = http.expectOne(BESOIN);
    expect(call.request.body).toEqual({
      officials: REQ,
      officialsLeadDays: 0,
    });
    call.flush({ event: MATCH, officials: OPEN });
    await settle();
    expect(line()).toContain('Ouvert aux officiels depuis le');
    expect(outputs.changed).toBe(1);
  });
});
