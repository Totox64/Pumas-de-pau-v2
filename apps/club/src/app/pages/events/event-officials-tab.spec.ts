import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { provideHttpClient } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import {
  type MatchEventDto,
  type MatchOfficialsDetailDto,
  type MatchOfficialsSummaryDto,
  type OfficialCandidateDto,
  plannedInvitation,
} from '@pumas/shared-contracts';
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
  createdAt: '',
  updatedAt: '',
};
const SUMMARY: MatchOfficialsSummaryDto = {
  requirement: REQ,
  locked: false,
  lockedAt: null,
  validated: true,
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

describe('EventOfficialsTab — admin officiels', () => {
  const ADMIN: MatchOfficialsDetailDto = {
    ...DETAIL,
    admin: { candidates: CANDIDATES },
  };

  it('actions : Verrouiller la liste et Modifier le besoin, Déverrouiller une fois verrouillé', () => {
    const { c } = setup(ADMIN);
    expect(c.lockAction()?.testId).toBe('lock');
    expect(c.lockAction()?.label).toBe('Verrouiller la liste');
    expect(c.requirementAction()?.testId).toBe('edit-requirement');
    expect(c.requirementAction()?.label).toBe('Modifier le besoin');

    const locked = setup({ ...ADMIN, locked: true, lockedAt: 'x' });
    expect(locked.c.lockAction()?.testId).toBe('unlock');
    expect(locked.c.lockAction()?.label).toBe('Déverrouiller');
    expect(locked.c.lockAction()?.disabledReason).toBeUndefined();
    expect(locked.c.requirementAction()?.disabledReason).toBe(
      REQUIREMENT_LOCK_REASON,
    );
    expect(locked.c.lockSummary()).toBeNull();
  });

  it('pendant une opération, « Verrouiller la liste » et « Modifier le besoin » sont grisés sans raison', () => {
    const { c } = setup(ADMIN);
    c['busy'].set(true);
    for (const action of [c.lockAction(), c.requirementAction()]) {
      expect(action?.disabled).toBe(true);
      expect(action?.disabledReason ?? null).toBeNull();
    }
  });

  it('candidats par poste avec case « Retenir » active sur les seuls présents ; résumé d’encadrement ; Verrouiller envoie la sélection', () => {
    const { el, c, http, fixture } = setup(ADMIN);
    const admin = el.querySelector('[data-testid="admin"]')!;
    const rows = admin.querySelectorAll('[data-testid="candidate"]');
    expect(rows).toHaveLength(3);
    expect(rows[0].textContent).toContain('Bidart');
    expect(
      (rows[1].querySelector('input[type="checkbox"]') as HTMLInputElement)
        .disabled,
    ).toBe(true);
    expect(
      (rows[2].querySelector('input[type="checkbox"]') as HTMLInputElement)
        .disabled,
    ).toBe(true);
    c['toggleRetain']('arbitre', 'helene', true);
    fixture.detectChanges();
    expect(c.lockSummary()).toContain('1 arbitre et 0 scoreur retenus');
    expect(c.lockSummary()).toContain('restera signalé insuffisant');
    c.lockAction()?.run();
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
    expect(c.lockAction()?.testId).toBe('unlock');
  });

  it('Déverrouiller envoie DELETE et revient en affectation ; VALIDATION_ERROR au verrouillage recharge le détail avec message', () => {
    const { el, c, http, fixture } = setup({
      ...ADMIN,
      locked: true,
      lockedAt: 'x',
    });
    c.lockAction()?.run();
    const req = http.expectOne('/api/events/e1/officiels/verrou');
    expect(req.request.method).toBe('DELETE');
    req.flush({ officials: ADMIN });
    fixture.detectChanges();
    expect(c.lockAction()?.testId).toBe('lock');
    c.lockAction()?.run();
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
    http.expectOne('/api/events/e1/officiels').flush({ officials: ADMIN });
  });
});

const PENDING_EVENT: MatchEventDto = { ...EVENT, officialsValidatedAt: null };
const PENDING_SUMMARY: MatchOfficialsSummaryDto = {
  ...SUMMARY,
  validated: false,
};
const PENDING_DETAIL: MatchOfficialsDetailDto = {
  ...DETAIL,
  validated: false,
  admin: { candidates: [] },
};
const VALIDATED_ADMIN_DETAIL: MatchOfficialsDetailDto = {
  ...DETAIL,
  admin: { candidates: CANDIDATES },
};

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
    // While pending, no lock action.
    expect(c.lockSummary()).toBeNull();
    expect(c.lockAction()).toBeNull();
    expect(c.requirementAction()).toBeNull();
    (
      el.querySelector(
        '[data-testid="validate-requirement"]',
      ) as HTMLButtonElement
    ).click();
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
    expect(c.lockAction()?.testId).toBe('lock');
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
    (
      el.querySelector(
        '[data-testid="cancel-requirement"]',
      ) as HTMLButtonElement
    ).click();
    fixture.detectChanges();
    expect(el.querySelector('[data-testid="requirement-form"]')).toBeNull();
    c.requirementAction()?.run();
    fixture.detectChanges();
    (
      el.querySelector(
        '[data-testid="validate-requirement"]',
      ) as HTMLButtonElement
    ).click();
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
    const { el, http, fixture } = setup(
      PENDING_DETAIL,
      PENDING_EVENT,
      PENDING_SUMMARY,
    );
    (
      el.querySelector(
        '[data-testid="validate-requirement"]',
      ) as HTMLButtonElement
    ).click();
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
    v.c.lockAction()?.run();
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
    const { el, http, fixture } = setup(
      PENDING_DETAIL,
      PENDING_EVENT,
      PENDING_SUMMARY,
    );
    (
      el.querySelector(
        '[data-testid="validate-requirement"]',
      ) as HTMLButtonElement
    ).click();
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
    (
      el.querySelector(
        '[data-testid="validate-requirement"]',
      ) as HTMLButtonElement
    ).click();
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
    expect(c.lockAction()?.testId).toBe('unlock');
    c.lockAction()?.run();
    http
      .expectOne('/api/events/e1/officiels/verrou')
      .flush({ officials: VALIDATED_ADMIN_DETAIL });
    fixture.detectChanges();
    expect(el.querySelector('[data-testid="requirement-form"]')).toBeNull();
  });
});
