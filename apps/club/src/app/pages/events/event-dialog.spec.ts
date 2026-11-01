import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { provideHttpClient } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import {
  MAT_DIALOG_DATA,
  MatDialog,
  MatDialogRef,
} from '@angular/material/dialog';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { of } from 'rxjs';
import { vi } from 'vitest';
import {
  EMPTY_REQUIREMENT,
  EVENT_TEXT_MAX,
  type EventDto,
  type EventTeamDto,
} from '@pumas/shared-contracts';
import { AuthService } from '../../core/auth/auth.service';
import { EventDialog, type EventDialogData } from './event-dialog';

const TEAMS: EventTeamDto[] = [
  {
    id: 't1',
    categoryId: 'c1',
    name: 'U13',
    officialDefaults: null,
    editable: true,
    createdAt: '',
    updatedAt: '',
  },
  {
    id: 't2',
    categoryId: 'c1',
    name: 'U15',
    officialDefaults: {
      arbitre: { count: 2, minLevel: 1 },
      scoreur: { count: 1, minLevel: 1 },
    },
    editable: true,
    createdAt: '',
    updatedAt: '',
  },
  {
    id: 't3',
    categoryId: 'c1',
    name: 'U11',
    officialDefaults: null,
    editable: false,
    createdAt: '',
    updatedAt: '',
  },
];
const EVENT: EventDto = {
  id: 'e1',
  teamId: 't2',
  type: 'match',
  title: 'Plateau',
  startsAt: '2026-09-26T13:00',
  endsAt: '2026-09-26T15:00',
  meetingAt: '2026-09-26T11:30',
  location: 'Nay',
  notes: null,
  isPrivate: false,
  seriesId: null,
  createdAt: '',
  updatedAt: '',
  officials: EMPTY_REQUIREMENT,
  locked: false,
  lockedAt: null,
  officialsValidatedAt: '2026-09-01T10:00:00.000Z',
};

function setup(
  data: Partial<EventDialogData> = {},
  roles: string[] = ['coach'],
  dialogOpen?: ReturnType<typeof vi.fn>,
) {
  const close = vi.fn();
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    imports: [EventDialog],
    providers: [
      provideHttpClient(),
      provideHttpClientTesting(),
      provideNoopAnimations(),
      {
        provide: MAT_DIALOG_DATA,
        useValue: {
          mode: 'create',
          teams: TEAMS,
          initialDate: '2026-09-26',
          teamName: (id: string) => TEAMS.find((t) => t.id === id)?.name ?? id,
          ...data,
        },
      },
      { provide: MatDialogRef, useValue: { close } },
      {
        provide: AuthService,
        useValue: {
          roles: () => roles,
          currentUser: () => null,
          isAuthenticated: () => true,
        },
      },
    ],
  });
  // The component injects its own `MatDialog` instance: override it.
  if (dialogOpen) {
    TestBed.overrideProvider(MatDialog, { useValue: { open: dialogOpen } });
  }
  const fixture = TestBed.createComponent(EventDialog);
  fixture.detectChanges();
  return {
    fixture,
    c: fixture.componentInstance,
    http: TestBed.inject(HttpTestingController),
    close,
    el: fixture.nativeElement as HTMLElement,
  };
}

describe('EventDialog — série à la création', () => {
  const repeatBox = (el: HTMLElement) =>
    el.querySelector<HTMLInputElement>(
      '[data-testid="repeat-fields"] input[type="checkbox"]',
    );
  const pickType = (
    fixture: { detectChanges(): void },
    c: EventDialog,
    type: 'match' | 'entrainement',
  ) => {
    c['form'].controls.type.setValue(type);
    fixture.detectChanges();
  };

  /** Mockup input: from Wednesday September 2, 2026, Monday and Wednesday until June 30, 2027. */
  function repeating() {
    const ctx = setup({ initialDate: '2026-09-02' });
    repeatBox(ctx.el)?.click();
    ctx.fixture.detectChanges();
    ctx.c['weekdays'].set([1, 3]);
    ctx.c['until'].set('2027-06-30');
    ctx.fixture.detectChanges();
    return ctx;
  }
  const saveButton = (el: HTMLElement) =>
    el.querySelector<HTMLButtonElement>('[data-testid="save"]');

  it('le bloc n’apparaît qu’en création d’un entraînement', () => {
    const creation = setup();
    expect(repeatBox(creation.el)).not.toBeNull();
    pickType(creation.fixture, creation.c, 'match');
    expect(repeatBox(creation.el)).toBeNull();

    const edition = setup({ mode: 'edit', event: EVENT });
    expect(repeatBox(edition.el)).toBeNull();
  });

  it('le bouton porte le nombre de séances', () => {
    const { el } = repeating();
    expect(saveButton(el)?.textContent).toContain('Créer 87 entraînements');
    expect(saveButton(el)?.disabled).toBe(false);
  });

  it('au singulier pour une seule séance', () => {
    const { fixture, c, el } = repeating();
    c['weekdays'].set([3]);
    c['until'].set('2026-09-02');
    fixture.detectChanges();
    expect(saveButton(el)?.textContent).toContain('Créer 1 entraînement');
    expect(saveButton(el)?.textContent).not.toContain('entraînements');
  });

  it.each([
    ['sans aucun jour', { weekdays: [], until: '2027-06-30' }],
    ['sans date de fin', { weekdays: [1, 3], until: '' }],
    ['au-delà du plafond', { weekdays: [1, 3], until: '2027-09-04' }],
    [
      'si aucun jour ne tombe dans la période',
      { weekdays: [1], until: '2026-09-03' },
    ],
  ])('le bouton est désactivé %s', (_label, { weekdays, until }) => {
    const { fixture, c, el } = repeating();
    c['weekdays'].set(weekdays);
    c['until'].set(until);
    fixture.detectChanges();
    expect(saveButton(el)?.textContent).toContain('Créer les entraînements');
    expect(saveButton(el)?.disabled).toBe(true);
  });

  it('envoie la série et ferme avec son résumé', () => {
    const { fixture, http, close, el } = repeating();
    saveButton(el)?.click();
    fixture.detectChanges();
    const call = http.expectOne('/api/events/series');
    expect(call.request.method).toBe('POST');
    expect(call.request.body).toMatchObject({
      type: 'entrainement',
      startsAt: '2026-09-02T18:00',
      endsAt: '2026-09-02T19:30',
      weekdays: [1, 3],
      until: '2027-06-30',
    });
    const series = {
      seriesId: 's1',
      count: 87,
      firstStartsAt: '2026-09-02T18:00',
      lastStartsAt: '2027-06-30T18:00',
    };
    call.flush({ series });
    expect(close).toHaveBeenCalledWith({
      kind: 'series-created',
      series,
      teamName: 'U13',
    });
  });

  it('« Répéter » coché puis type Match : création simple, sans jours ni fin', () => {
    const { fixture, c, http, el } = repeating();
    pickType(fixture, c, 'match');
    expect(saveButton(el)?.textContent).toContain("Créer l'événement");
    saveButton(el)?.click();
    const call = http.expectOne('/api/events');
    expect(call.request.body.type).toBe('match');
    expect(call.request.body.weekdays).toBeUndefined();
    expect(call.request.body.until).toBeUndefined();
    http.expectNone('/api/events/series');
  });

  it.each([
    [
      400,
      'VALIDATION_ERROR',
      "Aucune séance n'a été créée. Corrigez la saisie puis réessayez.",
    ],
    [
      403,
      'TEAM_FORBIDDEN',
      'Cette équipe ne fait pas partie de votre périmètre.',
    ],
    [500, 'INTERNAL', "Aucune séance n'a été créée. Réessayez."],
  ])('échec %i %s : message dédié', (status, code, text) => {
    const { fixture, http, close, el } = repeating();
    saveButton(el)?.click();
    http
      .expectOne('/api/events/series')
      .flush(
        { error: { code, message: 'x' } },
        { status, statusText: 'Erreur' },
      );
    fixture.detectChanges();
    expect(
      el.querySelector('[data-testid="server-banner"]')?.textContent,
    ).toContain(text);
    expect(close).not.toHaveBeenCalled();
  });
});

describe('EventDialog — création', () => {
  it('pré-remplit équipe, type entraînement, début à 18:00 le jour choisi et fin = début + 1 h 30', () => {
    const { c, el } = setup();
    expect(c['form'].getRawValue()).toMatchObject({
      teamId: 't1',
      type: 'entrainement',
      startsAt: '2026-09-26T18:00',
      endsAt: '2026-09-26T19:30',
    });
    expect(el.textContent).toContain('Nouvel événement');
    expect(el.textContent).toContain('Samedi 26 septembre 2026');
  });

  it('sans jour choisi, le début est à 18:00 à la date du club (Europe/Paris), pas celle du navigateur', () => {
    vi.useFakeTimers({
      now: new Date('2026-09-30T11:00:00Z'),
      toFake: ['Date'],
    });
    // Browser ahead of Paris (UTC+14): its local calendar already says 1 October.
    vi.spyOn(Date.prototype, 'getFullYear').mockReturnValue(2026);
    vi.spyOn(Date.prototype, 'getMonth').mockReturnValue(9);
    vi.spyOn(Date.prototype, 'getDate').mockReturnValue(1);
    try {
      const { c } = setup({ initialDate: undefined });
      expect(c['form'].getRawValue().startsAt).toBe('2026-09-30T18:00');
    } finally {
      vi.restoreAllMocks();
      vi.useRealTimers();
    }
  });

  it('borne la longueur des champs texte libres (title/location/notes)', () => {
    const { c } = setup();
    for (const [name, max] of [
      ['title', EVENT_TEXT_MAX.title],
      ['location', EVENT_TEXT_MAX.location],
      ['notes', EVENT_TEXT_MAX.notes],
    ] as const) {
      const ctrl = c['form'].controls[name];
      ctrl.setValue('');
      expect(ctrl.hasError('maxlength')).toBe(false); // empty -> valid (server stores null)
      ctrl.setValue('x'.repeat(max + 1));
      expect(ctrl.hasError('maxlength')).toBe(true);
      ctrl.setValue('x'.repeat(max));
      expect(ctrl.hasError('maxlength')).toBe(false);
      // Bound measured on the trimmed value (aligned with the server): `max`
      // significant characters surrounded by spaces remain valid.
      ctrl.setValue(`  ${'x'.repeat(max)}  `);
      expect(ctrl.hasError('maxlength')).toBe(false);
      ctrl.setValue(` ${'x'.repeat(max + 1)} `);
      expect(ctrl.hasError('maxlength')).toBe(true);
    }
  });

  it('la fin suit le début tant qu’elle n’a pas été modifiée, puis reste figée', () => {
    const { c } = setup();
    c['form'].controls.startsAt.setValue('2026-09-26T10:00');
    expect(c['form'].controls.endsAt.value).toBe('2026-09-26T11:30');
    c['markEndEdited']();
    c['form'].controls.endsAt.setValue('2026-09-26T12:00');
    c['form'].controls.startsAt.setValue('2026-09-26T09:00');
    expect(c['form'].controls.endsAt.value).toBe('2026-09-26T12:00');
  });

  it('signale fin ≤ début et rdv > début, et désactive Enregistrer', () => {
    const { c, fixture, el } = setup();
    c['markEndEdited']();
    c['form'].controls.endsAt.setValue('2026-09-26T18:00');
    c['form'].controls.meetingAt.setValue('2026-09-26T18:30');
    c['form'].markAllAsTouched();
    fixture.detectChanges();
    expect(c['form'].controls.endsAt.hasError('endNotAfterStart')).toBe(true);
    expect(c['form'].controls.meetingAt.hasError('meetingAfterStart')).toBe(
      true,
    );
    expect(el.textContent).toContain('La fin doit être postérieure au début.');
    expect(el.textContent).toContain('Le rendez-vous doit précéder le début.');
    expect(
      (el.querySelector('[data-testid="save"]') as HTMLButtonElement).disabled,
    ).toBe(true);
  });

  it('POST /events avec chaînes vides → null, puis ferme avec created', () => {
    const { c, http, close } = setup();
    c['form'].patchValue({ title: '  ', location: 'Stade', notes: '' });
    c['save']();
    const req = http.expectOne('/api/events');
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({
      teamId: 't1',
      type: 'entrainement',
      title: null,
      startsAt: '2026-09-26T18:00',
      endsAt: '2026-09-26T19:30',
      meetingAt: null,
      location: 'Stade',
      notes: null,
      isPrivate: false,
    });
    req.flush({ event: { ...EVENT, id: 'new' } });
    expect(close).toHaveBeenCalledWith({
      kind: 'created',
      event: { ...EVENT, id: 'new' },
    });
  });

  it('affiche l’encart serveur par code sans perdre la saisie', () => {
    const { c, http, fixture, el, close } = setup();
    c['form'].patchValue({ title: 'Garde-moi' });
    c['save']();
    http
      .expectOne('/api/events')
      .flush(
        { error: { code: 'TEAM_FORBIDDEN', message: 'x' } },
        { status: 403, statusText: 'Forbidden' },
      );
    fixture.detectChanges();
    expect(
      el.querySelector('[data-testid="server-banner"]')?.textContent,
    ).toContain('ne fait pas partie de votre périmètre');
    expect(c['form'].controls.title.value).toBe('Garde-moi');
    expect(close).not.toHaveBeenCalled();
  });
});

describe('EventDialog — édition', () => {
  it('charge l’événement, ne fait pas suivre la fin, PUT /events/:id puis updated', () => {
    const { c, http, close, el } = setup({ mode: 'edit', event: EVENT });
    expect(el.textContent).toContain("Modifier l'événement");
    expect(c['form'].getRawValue()).toMatchObject({
      teamId: 't2',
      type: 'match',
      title: 'Plateau',
      meetingAt: '2026-09-26T11:30',
      location: 'Nay',
    });
    c['form'].controls.startsAt.setValue('2026-09-26T14:00');
    expect(c['form'].controls.endsAt.value).toBe('2026-09-26T15:00');
    c['save']();
    const req = http.expectOne('/api/events/e1');
    expect(req.request.method).toBe('PUT');
    expect(req.request.body.type).toBe('match');
    expect('officials' in req.request.body).toBe(false);
    req.flush({ event: { ...EVENT, startsAt: '2026-09-26T14:00' } });
    expect(close).toHaveBeenCalledWith({
      kind: 'updated',
      event: { ...EVENT, startsAt: '2026-09-26T14:00' },
    });
  });

  it('EVENT_NOT_FOUND → encart avec action de rechargement qui ferme en stale', () => {
    const { c, http, fixture, el, close } = setup({
      mode: 'edit',
      event: EVENT,
    });
    c['save']();
    http
      .expectOne('/api/events/e1')
      .flush(
        { error: { code: 'EVENT_NOT_FOUND', message: 'x' } },
        { status: 404, statusText: 'Not Found' },
      );
    fixture.detectChanges();
    (el.querySelector('[data-testid="reload"]') as HTMLButtonElement).click();
    expect(close).toHaveBeenCalledWith({ kind: 'stale' });
  });

  it('le bouton Supprimer n’existe qu’en édition', () => {
    expect(setup().el.querySelector('[data-testid="delete"]')).toBeNull();
    expect(
      setup({ mode: 'edit', event: EVENT }).el.querySelector(
        '[data-testid="delete"]',
      ),
    ).not.toBeNull();
  });
});

describe('EventDialog — officiels', () => {
  const ADMIN = ['coach', 'officiel-admin'];
  const DEF = {
    arbitre: { count: 2, minLevel: 1 },
    scoreur: { count: 1, minLevel: 1 },
  };

  it('ne propose que les équipes éditables', () => {
    const { c } = setup();
    expect(c['editableTeams'].map((t) => t.id)).toEqual(['t1', 't2']);
  });

  it('en entraînement la section est absente ; en match sans défaut elle est dépliée à 0 × 0', () => {
    const { c, fixture, el } = setup({}, ADMIN);
    expect(el.querySelector('[data-testid="officials-panel"]')).toBeNull();
    c['form'].controls.type.setValue('match');
    fixture.detectChanges();
    expect(el.querySelector('[data-testid="officials-panel"]')).not.toBeNull();
    expect(c['expanded']()).toBe(true);
    expect(c['form'].controls.officials.value).toEqual(EMPTY_REQUIREMENT);
  });

  it('création : choisir une équipe à défaut copie le défaut et replie le panneau avec résumé « 2 AF1 · 1 SF1 — défaut U15 » ; tant que la section n’est pas touchée, changer d’équipe re-copie', () => {
    const { c, fixture, el } = setup({}, ADMIN);
    c['form'].controls.type.setValue('match');
    c['form'].controls.teamId.setValue('t2');
    fixture.detectChanges();
    expect(c['form'].controls.officials.value).toEqual(DEF);
    expect(c['expanded']()).toBe(false);
    expect(
      el.querySelector('[data-testid="officials-summary"]')?.textContent,
    ).toContain('2 AF1 · 1 SF1 — défaut U15');
    c['form'].controls.teamId.setValue('t1');
    expect(c['form'].controls.officials.value).toEqual(EMPTY_REQUIREMENT);
    c['form'].controls.teamId.setValue('t2');
    c['markOfficialsTouched']();
    c['form'].controls.officials.setValue({
      ...DEF,
      scoreur: { count: 0, minLevel: null },
    });
    c['form'].controls.teamId.setValue('t1');
    expect(c['form'].controls.officials.value).toEqual({
      ...DEF,
      scoreur: { count: 0, minLevel: null },
    });
  });

  it('admin officiels : envoie officials dans le corps d’un match créé', () => {
    const { c, http } = setup({}, ADMIN);
    c['form'].controls.type.setValue('match');
    c['form'].controls.teamId.setValue('t2');
    c['save']();
    expect(http.expectOne('/api/events').request.body).toMatchObject({
      type: 'match',
      teamId: 't2',
      officials: DEF,
    });
  });

  it('édition d’un match verrouillé : mention de verrou, type et « Supprimer » désactivés, aucun panneau, officials absent du PUT', () => {
    const { c, el, http } = setup(
      {
        mode: 'edit',
        event: {
          ...EVENT,
          officials: DEF,
          locked: true,
          lockedAt: '2026-09-22T16:42:00.000Z',
        },
      },
      ['bureau-admin', 'officiel-admin'],
    );
    expect(el.querySelector('[data-testid="officials-panel"]')).toBeNull();
    expect(
      el.querySelector('[data-testid="officials-locked"]')?.textContent,
    ).toContain('La liste des officiels est verrouillée');
    expect(c['form'].controls.type.disabled).toBe(true);
    expect(
      (el.querySelector('[data-testid="delete"]') as HTMLButtonElement)
        .disabled,
    ).toBe(true);
    c['save']();
    const body = http.expectOne(`/api/events/${EVENT.id}`).request.body;
    expect('officials' in body).toBe(false);
  });
});

describe('EventDialog — événement privé', () => {
  const checkbox = (el: HTMLElement) =>
    el.querySelector('[data-testid="is-private"] input') as HTMLInputElement;

  it('la case « Événement privé » est décochée par défaut et envoyée dans le corps', () => {
    const { c, el, http } = setup();
    expect(checkbox(el).checked).toBe(false);
    expect(el.textContent).toContain('Événement privé');
    c['save']();
    expect(http.expectOne('/api/events').request.body.isPrivate).toBe(false);
  });

  it('cocher la case envoie isPrivate: true', () => {
    const { c, fixture, el, http } = setup();
    checkbox(el).click();
    fixture.detectChanges();
    c['save']();
    expect(http.expectOne('/api/events').request.body.isPrivate).toBe(true);
  });

  it('un événement privé ouvre le dialogue case cochée ; la décocher envoie isPrivate: false', () => {
    const { c, fixture, el, http } = setup({
      mode: 'edit',
      event: { ...EVENT, isPrivate: true },
    });
    expect(checkbox(el).checked).toBe(true);
    checkbox(el).click();
    fixture.detectChanges();
    c['save']();
    expect(
      http.expectOne(`/api/events/${EVENT.id}`).request.body.isPrivate,
    ).toBe(false);
  });
});

describe('EventDialog — volet officiels (DF-010)', () => {
  function pickType(
    fixture: { detectChanges(): void },
    c: EventDialog,
    type: 'match' | 'entrainement',
  ) {
    c['form'].controls.type.setValue(type);
    fixture.detectChanges();
  }
  function save(fixture: {
    nativeElement: HTMLElement;
    detectChanges(): void;
  }) {
    fixture.detectChanges();
    (
      fixture.nativeElement.querySelector(
        '[data-testid="save"]',
      ) as HTMLButtonElement
    ).click();
  }

  it('coach, création d’un match : pas de panneau officiels, ligne d’information, officials absent du POST', () => {
    const { c, fixture, el, http } = setup({}, ['coach']);
    pickType(fixture, c, 'match');
    expect(el.querySelector('[data-testid="officials-panel"]')).toBeNull();
    expect(
      el.querySelector('[data-testid="officials-pending-hint"]')?.textContent,
    ).toContain('sera proposé à l’admin officiels pour validation');
    save(fixture);
    const req = http.expectOne('/api/events');
    expect(req.request.body.type).toBe('match');
    expect('officials' in req.request.body).toBe(false);
  });

  it('coach + officiel-admin, création : panneau pré-rempli depuis le défaut d’équipe, officials envoyé', () => {
    const { c, fixture, el, http } = setup({}, ['coach', 'officiel-admin']);
    c['form'].controls.teamId.setValue('t2');
    pickType(fixture, c, 'match');
    expect(el.querySelector('[data-testid="officials-panel"]')).not.toBeNull();
    save(fixture);
    expect(http.expectOne('/api/events').request.body.officials).toEqual(
      TEAMS[1].officialDefaults,
    );
  });

  it('édition d’un entraînement passé en match : ligne d’information « à valider » comme en création, y compris pour un officiel-admin (sans panneau)', () => {
    const training: EventDto = {
      id: 'e2',
      teamId: 't1',
      type: 'entrainement',
      title: null,
      startsAt: '2026-09-26T13:00',
      endsAt: '2026-09-26T15:00',
      meetingAt: null,
      location: null,
      notes: null,
      isPrivate: false,
      seriesId: null,
      createdAt: '',
      updatedAt: '',
    };
    const hint = '[data-testid="officials-pending-hint"]';
    const coach = setup({ mode: 'edit', event: training }, ['coach']);
    expect(coach.el.querySelector(hint)).toBeNull();
    pickType(coach.fixture, coach.c, 'match');
    expect(coach.el.querySelector(hint)?.textContent).toContain(
      'sera proposé à l’admin officiels pour validation',
    );
    const admin = setup({ mode: 'edit', event: training }, [
      'coach',
      'officiel-admin',
    ]);
    expect(admin.el.querySelector(hint)).toBeNull();
    pickType(admin.fixture, admin.c, 'match');
    expect(
      admin.el.querySelector('[data-testid="officials-panel"]'),
    ).toBeNull();
    expect(admin.el.querySelector(hint)?.textContent).toContain(
      'sera à valider dans la fenêtre de consultation',
    );
    const match = setup({ mode: 'edit', event: EVENT }, ['coach']);
    expect(match.el.querySelector(hint)).toBeNull();
  });

  it('édition d’un match, même admin : aucun panneau officiels, officials absent du PUT', () => {
    const { fixture, el, http } = setup({ mode: 'edit', event: EVENT }, [
      'bureau-admin',
      'officiel-admin',
    ]);
    expect(el.querySelector('[data-testid="officials-panel"]')).toBeNull();
    save(fixture);
    expect('officials' in http.expectOne('/api/events/e1').request.body).toBe(
      false,
    );
  });
});

describe('EventDialog — suppression', () => {
  it('ferme sur { kind: "deleted" } une fois la suppression confirmée', () => {
    const dialogOpen = vi.fn().mockReturnValue({ afterClosed: () => of(true) });
    const { el, close } = setup(
      { mode: 'edit', event: EVENT },
      ['coach'],
      dialogOpen,
    );

    (el.querySelector('[data-testid="delete"]') as HTMLButtonElement).click();

    expect(dialogOpen).toHaveBeenCalledTimes(1);
    expect(close).toHaveBeenCalledWith({ kind: 'deleted' });
  });
});
