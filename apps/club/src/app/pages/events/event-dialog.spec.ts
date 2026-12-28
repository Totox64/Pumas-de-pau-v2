import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { provideHttpClient } from '@angular/common/http';
import { OverlayContainer } from '@angular/cdk/overlay';
import { TestBed } from '@angular/core/testing';
import {
  MAT_DIALOG_DATA,
  MatDialog,
  MatDialogRef,
} from '@angular/material/dialog';
import { MatTooltip } from '@angular/material/tooltip';
import { By } from '@angular/platform-browser';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { Subject, of } from 'rxjs';
import { vi } from 'vitest';
import {
  EMPTY_REQUIREMENT,
  EVENT_TEXT_MAX,
  type EventDto,
  type EventTeamDto,
  plannedInvitation,
} from '@pumas/shared-contracts';
import { AuthService } from '../../core/auth/auth.service';
import {
  clickDialogMenuAction,
  dialogMenuItem,
  openDialogMenu,
} from '../../shared/dialog/testing';
import { EventDialog, type EventDialogData } from './event-dialog';

const SERIES_REASON =
  'Aucune séance à créer : ajustez les jours ou la date de fin.';
const LOCK_REASON =
  "Liste verrouillée : déverrouillez-la pour supprimer l'évènement.";

const TEAMS: EventTeamDto[] = [
  {
    id: 't1',
    categoryId: 'c1',
    name: 'U13',
    officialDefaults: null,
    editable: true,
    coached: true,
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
    coached: true,
    createdAt: '',
    updatedAt: '',
  },
  {
    id: 't3',
    categoryId: 'c1',
    name: 'U11',
    officialDefaults: null,
    editable: false,
    coached: false,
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
  invitation: plannedInvitation('2026-09-26T13:00'),
  createdAt: '',
  updatedAt: '',
  officials: EMPTY_REQUIREMENT,
  locked: false,
  lockedAt: null,
  officialsValidatedAt: '2026-09-01T10:00:00.000Z',
  officialsOpening: {
    leadDays: 0,
    openAt: null,
    openedAt: '2026-09-01T10:00:00.000Z',
  },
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

  it('le bloc se place juste au-dessus des notes', () => {
    const { el } = setup();
    const repeat = el.querySelector('[data-testid="repeat-fields"]');
    const notes = el.querySelector('[formcontrolname="notes"]');
    expect(repeat?.nextElementSibling?.contains(notes)).toBe(true);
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
    expect(saveButton(el)?.getAttribute('aria-disabled')).toBe('true');
    const tooltip = fixture.debugElement
      .query(By.css('[data-testid="save"]'))
      .injector.get(MatTooltip);
    expect(tooltip.message).toBe(SERIES_REASON);
  });

  it('sans séance à créer, un clic sur le bouton explique et n’envoie rien', async () => {
    const { fixture, c, el, http, close } = repeating();
    c['weekdays'].set([]);
    fixture.detectChanges();
    saveButton(el)?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    await new Promise((resolve) => setTimeout(resolve));
    await fixture.whenStable();
    http.expectNone(() => true);
    expect(close).not.toHaveBeenCalled();
    expect(
      TestBed.inject(OverlayContainer).getContainerElement().textContent,
    ).toContain(SERIES_REASON);
  });

  it('une série valide ne porte aucune raison sur le bouton', () => {
    const { fixture, el } = repeating();
    expect(saveButton(el)?.hasAttribute('aria-disabled')).toBe(false);
    const tooltip = fixture.debugElement
      .query(By.css('[data-testid="save"]'))
      .injector.get(MatTooltip);
    expect(tooltip.message).toBe('');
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
      invitation: plannedInvitation('2026-09-02T18:00'),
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

  it('le jour coché d’office suit le début jusqu’à l’envoi, même après un passage par Match', () => {
    const { fixture, c, http, el } = setup({ initialDate: '2026-09-02' });
    repeatBox(el)?.click();
    fixture.detectChanges();
    pickType(fixture, c, 'match');
    c['form'].controls.startsAt.setValue('2026-09-04T18:00');
    pickType(fixture, c, 'entrainement');
    c['until'].set('2026-09-18');
    fixture.detectChanges();
    expect(saveButton(el)?.textContent).toContain('Créer 3 entraînements');
    saveButton(el)?.click();
    expect(http.expectOne('/api/events/series').request.body.weekdays).toEqual([
      5,
    ]);
  });

  it('« Répéter » coché puis type Match : création simple, sans jours ni fin', () => {
    const { fixture, c, http, el } = repeating();
    pickType(fixture, c, 'match');
    expect(saveButton(el)?.textContent).toContain("Créer l'évènement");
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

describe('EventDialog — modifier une séance de série', () => {
  const SESSION: EventDto = {
    id: 'e9',
    teamId: 't1',
    type: 'entrainement',
    title: 'Séance',
    startsAt: '2027-01-13T18:00',
    endsAt: '2027-01-13T19:30',
    meetingAt: '2027-01-13T17:45',
    location: 'Stade',
    notes: null,
    isPrivate: false,
    seriesId: 's1',
    invitation: plannedInvitation('2027-01-13T18:00'),
    createdAt: '',
    updatedAt: '',
  };
  const SUMMARY = {
    count: 49,
    firstStartsAt: '2027-01-13T18:00',
    lastStartsAt: '2027-06-30T18:00',
    hasStatuses: false,
  };
  const FOLLOWING_URL = '/api/events/e9/suivantes';
  const scopes = (el: HTMLElement) =>
    el.querySelectorAll<HTMLInputElement>(
      '[data-testid="scope"] input[type="radio"]',
    );
  const saveButton = (el: HTMLElement) =>
    el.querySelector<HTMLButtonElement>('[data-testid="save"]');
  const recap = (el: HTMLElement) =>
    el.querySelector('[data-testid="following-recap"]');

  function session(event: EventDto = SESSION, summary: unknown = SUMMARY) {
    const ctx = setup({ mode: 'edit', event });
    const call = ctx.http.expectOne(FOLLOWING_URL);
    expect(call.request.method).toBe('GET');
    if (summary) call.flush(summary);
    else
      call.flush(
        { error: { code: 'INTERNAL', message: 'x' } },
        { status: 500, statusText: 'Erreur' },
      );
    ctx.fixture.detectChanges();
    return ctx;
  }
  function following(event?: EventDto, summary?: unknown) {
    const ctx = session(event, summary);
    scopes(ctx.el)[1].click();
    ctx.fixture.detectChanges();
    return ctx;
  }
  const time = (el: HTMLElement, id: string) =>
    el.querySelector<HTMLInputElement>(`[data-testid="${id}"]`);
  const typeTime = (
    fixture: { detectChanges(): void },
    el: HTMLElement,
    id: string,
    value: string,
  ) => {
    const input = time(el, id);
    if (!input) throw new Error(`missing ${id}`);
    input.value = value;
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();
  };

  it('hors série : ni cartes, ni appel de résumé', () => {
    const { el, http } = setup({
      mode: 'edit',
      event: { ...SESSION, seriesId: null },
    });
    expect(scopes(el)).toHaveLength(0);
    http.expectNone(FOLLOWING_URL);
    expect(saveButton(el)?.textContent).toContain('Enregistrer');
  });

  it('le focus initial reste sur la croix : aucun cdkFocusInitial', () => {
    const { el } = session();
    expect(el.querySelector('[cdkfocusinitial]')).toBeNull();
  });

  it('propose les deux portées, « Cette séance » présélectionnée', () => {
    const { el } = session();
    expect(el.textContent).toContain('Appliquer à');
    expect(scopes(el)[0].checked).toBe(true);
    expect(el.textContent).toContain('Tout reste modifiable.');
    expect(el.textContent).toContain('49 séances jusqu’au 30 juin');
  });

  it('« Cette séance » : avertit de la sortie de série et envoie sur la route habituelle', () => {
    const { fixture, c, http, el } = session();
    expect(el.textContent).toContain(
      "Changer d'équipe ou de type retire cette séance de la série.",
    );
    expect(time(el, 'following-start')).toBeNull();
    c['form'].controls.location.setValue('Gymnase');
    fixture.detectChanges();
    saveButton(el)?.click();
    const call = http.expectOne('/api/events/e9');
    expect(call.request.method).toBe('PUT');
    expect(call.request.body.location).toBe('Gymnase');
  });

  it('« Suivantes » : la case privée reste entre le titre et les heures', () => {
    const { el } = following();
    const box = el.querySelector('[data-testid="is-private"]') as HTMLElement;
    const title = el.querySelector('[formcontrolname="title"]') as HTMLElement;
    const start = time(el, 'following-start') as HTMLElement;
    expect(title.compareDocumentPosition(box)).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    );
    expect(box.compareDocumentPosition(start)).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    );
  });

  it('« Suivantes » : équipe, type et jour figés, heures seules, reste modifiable', () => {
    const { c, el } = following();
    expect(c['form'].controls.teamId.disabled).toBe(true);
    expect(c['form'].controls.type.disabled).toBe(true);
    expect(el.querySelector('[data-testid="following-day"]')).not.toBeNull();
    expect(time(el, 'following-start')?.type).toBe('time');
    expect(time(el, 'following-start')?.value).toBe('18:00');
    expect(time(el, 'following-end')?.value).toBe('19:30');
    expect(time(el, 'following-meeting')?.value).toBe('17:45');
    expect(el.querySelector('input[type="datetime-local"]')).toBeNull();
    expect(c['form'].controls.title.enabled).toBe(true);
    expect(c['form'].controls.notes.enabled).toBe(true);
    expect(c['form'].controls.isPrivate.enabled).toBe(true);
    expect(el.textContent).not.toContain(
      "Changer d'équipe ou de type retire cette séance de la série.",
    );
  });

  it('« Suivantes » : annonce la portée et l’écrasement des retouches', () => {
    const { el } = following();
    expect(recap(el)?.textContent?.replace(/\s+/g, ' ')).toContain(
      "S'applique aux 49 séances du 13 janvier au 30 juin 2027. Les modifications faites séance par séance seront remplacées. Les séances antérieures ne changent pas.",
    );
    expect(saveButton(el)?.textContent).toContain('Enregistrer 49 séances');
  });

  it('« Suivantes » : envoie la date de la séance avec les heures saisies', () => {
    const { fixture, http, el, close } = following();
    typeTime(fixture, el, 'following-start', '18:30');
    typeTime(fixture, el, 'following-end', '20:00');
    typeTime(fixture, el, 'following-meeting', '18:15');
    saveButton(el)?.click();
    const call = http.expectOne(FOLLOWING_URL);
    expect(call.request.method).toBe('PUT');
    expect(call.request.body).toMatchObject({
      teamId: 't1',
      type: 'entrainement',
      startsAt: '2027-01-13T18:30',
      endsAt: '2027-01-13T20:00',
      meetingAt: '2027-01-13T18:15',
      isPrivate: false,
    });
    call.flush({ event: SESSION, count: 49 });
    expect(close).toHaveBeenCalledWith({ kind: 'updated', event: SESSION });
  });

  it('« Suivantes » : conserve l’écart de jours de la fin et du rendez-vous', () => {
    const { fixture, http, el } = following({
      ...SESSION,
      startsAt: '2027-01-13T23:00',
      endsAt: '2027-01-14T00:30',
      meetingAt: '2027-01-12T20:00',
    });
    typeTime(fixture, el, 'following-end', '01:00');
    typeTime(fixture, el, 'following-meeting', '21:00');
    saveButton(el)?.click();
    expect(http.expectOne(FOLLOWING_URL).request.body).toMatchObject({
      startsAt: '2027-01-13T23:00',
      endsAt: '2027-01-14T01:00',
      meetingAt: '2027-01-12T21:00',
    });
  });

  it('« Suivantes » : signale une fin et un rendez-vous tombant un autre jour', () => {
    const { el } = following({
      ...SESSION,
      startsAt: '2027-01-13T23:00',
      endsAt: '2027-01-14T00:30',
      meetingAt: '2027-01-12T20:00',
    });
    expect(el.textContent).toContain('Fin le lendemain du début.');
    expect(el.textContent).toContain('Rendez-vous la veille du début.');
  });

  it('« Suivantes » : signale un écart de plusieurs jours', () => {
    const { el } = following({
      ...SESSION,
      startsAt: '2027-01-13T18:00',
      endsAt: '2027-01-15T19:30',
      meetingAt: '2027-01-10T17:00',
    });
    expect(el.textContent).toContain('Fin 2 jours après le début.');
    expect(el.textContent).toContain('Rendez-vous 3 jours avant le début.');
  });

  it('« Suivantes » : rien à signaler le jour même, ni sans rendez-vous', () => {
    const { fixture, el } = following({
      ...SESSION,
      startsAt: '2027-01-13T23:00',
      endsAt: '2027-01-13T23:30',
      meetingAt: '2027-01-12T20:00',
    });
    expect(el.textContent).not.toContain('Fin le lendemain');
    expect(el.textContent).toContain('Rendez-vous la veille du début.');
    typeTime(fixture, el, 'following-meeting', '');
    expect(el.textContent).not.toContain('Rendez-vous la veille');
  });

  it('« Suivantes » : un rendez-vous vidé part à null', () => {
    const { fixture, http, el } = following();
    typeTime(fixture, el, 'following-meeting', '');
    saveButton(el)?.click();
    expect(http.expectOne(FOLLOWING_URL).request.body.meetingAt).toBeNull();
  });

  it.each([
    [
      'une fin avant le début',
      'following-end',
      '17:00',
      'Le même jour, la fin doit suivre le début.',
    ],
    [
      'un rendez-vous après le début',
      'following-meeting',
      '18:30',
      'Le rendez-vous doit précéder le début.',
    ],
  ])('« Suivantes » : bloque %s', (_label, id, value, message) => {
    const { fixture, c, http, el } = following();
    typeTime(fixture, el, id, value);
    const control = id === 'following-end' ? 'endTime' : 'meetingTime';
    c['form'].controls.followingTimes.controls[control].markAsTouched();
    fixture.detectChanges();
    expect(saveButton(el)?.disabled).toBe(true);
    expect(el.textContent).toContain(message);
    http.expectNone(FOLLOWING_URL);
  });

  it('changer le début réévalue la fin', () => {
    const { fixture, el } = following();
    typeTime(fixture, el, 'following-start', '20:00');
    expect(saveButton(el)?.disabled).toBe(true);
    typeTime(fixture, el, 'following-start', '18:30');
    expect(saveButton(el)?.disabled).toBe(false);
  });

  it('une saisie faite en « Cette séance » ne passe pas dans les champs figés de « Suivantes »', () => {
    const { fixture, c, http, el } = session();
    c['form'].controls.teamId.setValue('t2');
    c['form'].controls.type.setValue('match');
    c['form'].controls.startsAt.setValue('2027-01-20T18:00');
    fixture.detectChanges();

    scopes(el)[1].click();
    fixture.detectChanges();

    expect(c['form'].controls.teamId.value).toBe('t1');
    expect(c['form'].controls.type.value).toBe('entrainement');
    expect(el.textContent).toContain('Mercredi 13 janvier 2027');
    saveButton(el)?.click();
    expect(http.expectOne(FOLLOWING_URL).request.body).toMatchObject({
      teamId: 't1',
      type: 'entrainement',
      startsAt: '2027-01-13T18:00',
    });
  });

  it('revenir à « Cette séance » rend ce qui y avait été saisi', () => {
    const { fixture, c, el } = session();
    c['form'].controls.teamId.setValue('t2');
    c['form'].controls.startsAt.setValue('2027-01-20T18:00');
    c['form'].controls.endsAt.setValue('2027-01-20T19:30');
    fixture.detectChanges();

    scopes(el)[1].click();
    fixture.detectChanges();
    scopes(el)[0].click();
    fixture.detectChanges();

    expect(c['form'].controls.teamId.value).toBe('t2');
    expect(c['form'].controls.startsAt.value).toBe('2027-01-20T18:00');
    expect(c['form'].controls.endsAt.value).toBe('2027-01-20T19:30');
  });

  it('« Suivantes » refusé car la séance a changé ailleurs : message clair et rechargement', () => {
    const { fixture, http, el } = following();
    saveButton(el)?.click();
    http
      .expectOne(FOLLOWING_URL)
      .flush(
        { error: { code: 'VALIDATION_ERROR', message: 'x' } },
        { status: 400, statusText: 'Bad Request' },
      );
    fixture.detectChanges();
    expect(
      el.querySelector('[data-testid="server-banner"]')?.textContent,
    ).toContain('Cette séance a peut-être changé entre-temps.');
    expect(el.querySelector('[data-testid="reload"]')).not.toBeNull();
  });

  it('revenir à « Cette séance » restitue la saisie et les champs', () => {
    const { fixture, c, el } = following();
    c['form'].controls.location.setValue('Gymnase');
    scopes(el)[0].click();
    fixture.detectChanges();
    expect(c['form'].controls.teamId.enabled).toBe(true);
    expect(c['form'].controls.type.enabled).toBe(true);
    expect(c['form'].controls.startsAt.enabled).toBe(true);
    expect(c['form'].controls.location.value).toBe('Gymnase');
    expect(el.querySelector('input[type="datetime-local"]')).not.toBeNull();
    expect(saveButton(el)?.textContent).not.toContain('49');
  });

  it('résumé indisponible : libellés sans chiffre, envoi possible', () => {
    const { el, http } = following(SESSION, null);
    expect(el.textContent).toContain('Toutes les séances à partir de celle-ci');
    expect(recap(el)?.textContent).not.toMatch(/\d/);
    expect(saveButton(el)?.textContent?.trim()).toBe('Enregistrer');
    saveButton(el)?.click();
    expect(http.expectOne(FOLLOWING_URL).request.method).toBe('PUT');
  });

  it('dernière séance de la série : une seule séance, au singulier', () => {
    const { el } = following(SESSION, {
      count: 1,
      firstStartsAt: '2027-01-13T18:00',
      lastStartsAt: '2027-01-13T18:00',
      hasStatuses: false,
    });
    expect(recap(el)?.textContent).toContain("S'applique à cette seule séance");
    expect(saveButton(el)?.textContent?.trim()).toBe('Enregistrer');
  });

  it('409 NOT_IN_SERIES : message dédié et rechargement', () => {
    const { fixture, http, el, close } = following();
    saveButton(el)?.click();
    http
      .expectOne(FOLLOWING_URL)
      .flush(
        { error: { code: 'NOT_IN_SERIES', message: 'x' } },
        { status: 409, statusText: 'Conflict' },
      );
    fixture.detectChanges();
    expect(
      el.querySelector('[data-testid="server-banner"]')?.textContent,
    ).toContain(
      "Cette séance ne fait plus partie d'une série. Rechargez pour la modifier seule.",
    );
    el.querySelector<HTMLButtonElement>('[data-testid="reload"]')?.click();
    expect(close).toHaveBeenCalledWith({ kind: 'stale' });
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
    expect(el.textContent).toContain('Nouvel évènement');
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
      inviteLeadDays: 7,
      inviteesMode: 'team',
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
    expect(el.textContent).toContain("Modifier l'évènement");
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

  it('« Supprimer » n’existe qu’en édition, dans le menu « Autres actions »', async () => {
    const creation = setup();
    expect(creation.el.querySelector('[data-testid="dialog-menu"]')).toBeNull();
    expect(creation.el.querySelector('[data-testid="delete"]')).toBeNull();

    const edition = setup({ mode: 'edit', event: EVENT });
    expect(edition.el.querySelector('[data-testid="delete"]')).toBeNull();
    await openDialogMenu(edition.fixture);
    const item = dialogMenuItem('delete');
    expect(item?.textContent).toContain('Supprimer');
    expect(item?.disabled).toBe(false);
    expect(item?.querySelector('.app-dialog__menu-reason')).toBeNull();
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

  it('édition d’un match verrouillé : mention de verrou, type et « Supprimer » désactivés, aucun panneau, officials absent du PUT', async () => {
    const { c, el, http, fixture } = setup(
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
      el.querySelector('[data-testid="officials-locked"]')?.textContent?.trim(),
    ).toBe('Liste des officiels verrouillée : type et suppression bloqués.');
    expect(c['form'].controls.type.disabled).toBe(true);
    await openDialogMenu(fixture);
    const remove = dialogMenuItem('delete');
    expect(remove?.getAttribute('aria-disabled')).toBe('true');
    expect(
      remove?.querySelector('.app-dialog__menu-reason')?.textContent?.trim(),
    ).toBe(LOCK_REASON);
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
    expect(el.textContent).toContain('Évènement privé');
    c['save']();
    expect(http.expectOne('/api/events').request.body.isPrivate).toBe(false);
  });

  it('la case se place entre le titre et les dates, sans phrase descriptive', () => {
    const { el } = setup();
    const box = el.querySelector('[data-testid="is-private"]') as HTMLElement;
    const title = el.querySelector('[formcontrolname="title"]') as HTMLElement;
    const start = el.querySelector(
      '[formcontrolname="startsAt"]',
    ) as HTMLElement;
    expect(title.compareDocumentPosition(box)).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    );
    expect(box.compareDocumentPosition(start)).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    );
    expect(el.textContent).not.toContain("n'apparaît pas sur le site public");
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

  it('coach, création d’un match : pas de panneau officiels, officials absent du POST', () => {
    const { c, fixture, el, http } = setup({}, ['coach']);
    pickType(fixture, c, 'match');
    expect(el.querySelector('[data-testid="officials-panel"]')).toBeNull();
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

  it('aucune phrase d’aide superflue', () => {
    const banned = [
      'Facultatif',
      '1 h 30 après le début',
      'Vous êtes admin officiels',
      'sera proposé à l’admin officiels',
      'sera à valider dans la fenêtre',
    ];
    for (const roles of [['coach'], ['coach', 'officiel-admin']]) {
      const { c, fixture, el } = setup({}, roles);
      pickType(fixture, c, 'match');
      for (const text of banned) {
        expect(el.textContent).not.toContain(text);
      }
      expect(
        el.querySelector('[data-testid="officials-pending-hint"]'),
      ).toBeNull();
    }
  });

  it('édition d’un entraînement passé en match : aucune ligne d’attente', () => {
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
      invitation: plannedInvitation('2026-09-26T13:00'),
      createdAt: '',
      updatedAt: '',
    };
    const coach = setup({ mode: 'edit', event: training }, ['coach']);
    pickType(coach.fixture, coach.c, 'match');
    expect(
      coach.el.querySelector('[data-testid="officials-pending-hint"]'),
    ).toBeNull();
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
  it('ferme sur { kind: "deleted" } une fois la suppression confirmée', async () => {
    const dialogOpen = vi.fn().mockReturnValue({ afterClosed: () => of(true) });
    const { fixture, close } = setup(
      { mode: 'edit', event: EVENT },
      ['coach'],
      dialogOpen,
    );

    await clickDialogMenuAction(fixture, 'delete');

    expect(dialogOpen).toHaveBeenCalledTimes(1);
    expect(close).toHaveBeenCalledWith({ kind: 'deleted' });
  });
});

describe('EventDialog — cadre de modale', () => {
  const bar = (el: HTMLElement) => el.querySelector('.app-dialog__actions');

  it('en-tête : sur-titre selon le mode, titre = jour du début', () => {
    const creation = setup();
    expect(
      creation.el.querySelector('.app-dialog__kicker')?.textContent?.trim(),
    ).toBe('Nouvel évènement');
    expect(
      creation.el.querySelector('.app-dialog__title')?.textContent?.trim(),
    ).toBe(creation.c['heading']());
    expect(creation.c['heading']()).not.toBe('Date à définir');

    const edition = setup({ mode: 'edit', event: EVENT });
    expect(
      edition.el.querySelector('.app-dialog__kicker')?.textContent?.trim(),
    ).toBe("Modifier l'évènement");
  });

  it('la croix ferme sans résultat', () => {
    const { el, close } = setup();
    el.querySelector<HTMLButtonElement>(
      '[data-testid="dialog-close"]',
    )?.click();
    expect(close).toHaveBeenCalledWith();
  });

  it('création : la note « * champs obligatoires » est dans la barre, avec Annuler et le bouton principal', () => {
    const { el, close } = setup();
    expect(bar(el)?.querySelector('[appDialogNote]')?.textContent?.trim()).toBe(
      '* champs obligatoires',
    );
    expect(
      bar(el)?.querySelector('[data-testid="save"]')?.textContent?.trim(),
    ).toBe("Créer l'évènement");
    const cancel = Array.from(
      bar(el)?.querySelectorAll<HTMLButtonElement>('button') ?? [],
    ).find((b) => b.textContent?.trim() === 'Annuler');
    cancel?.click();
    expect(close).toHaveBeenCalledWith();
  });

  it('édition : pas de note dans la barre', () => {
    const { el } = setup({ mode: 'edit', event: EVENT });
    expect(bar(el)?.querySelector('[appDialogNote]')).toBeNull();
    expect(bar(el)?.textContent).not.toContain('champs obligatoires');
  });

  it.each([
    ['en création', {}],
    ['en édition', { mode: 'edit' as const, event: EVENT }],
  ])(
    'le bouton principal est actif dès l’ouverture %s, sans saisie',
    (_label, data) => {
      const { c, el } = setup(data);
      expect(c['formStatus']()).toBe('VALID');
      expect(
        el.querySelector<HTMLButtonElement>('[data-testid="save"]')?.disabled,
      ).toBe(false);
    },
  );

  it('le bouton principal suit la validité du formulaire', () => {
    const { fixture, c, el } = setup();
    const save = () =>
      el.querySelector<HTMLButtonElement>('[data-testid="save"]');
    expect(save()?.disabled).toBe(false);
    c['form'].controls.teamId.setValue('');
    fixture.detectChanges();
    expect(save()?.disabled).toBe(true);
    c['form'].controls.teamId.setValue('t1');
    fixture.detectChanges();
    expect(save()?.disabled).toBe(false);
  });

  it.each([
    ['en création', {}],
    ['en édition', { mode: 'edit' as const, event: EVENT }],
    [
      'sur un match verrouillé',
      { mode: 'edit' as const, event: { ...EVENT, locked: true } },
    ],
  ])(
    'le focus initial reste sur la croix %s : aucun cdkFocusInitial',
    (_label, data) => {
      const { el } = setup(data);
      expect(el.querySelector('[cdkfocusinitial]')).toBeNull();
    },
  );
});

describe('EventDialog — présences', () => {
  const PLAYERS = [
    { userId: 'u1', firstName: 'Léa', lastName: 'Abadie' },
    { userId: 'u2', firstName: 'Hugo', lastName: 'Berges' },
  ];
  const LAUNCHED: EventDto = {
    ...EVENT,
    invitation: {
      ...plannedInvitation(EVENT.startsAt),
      launchedAt: '2026-09-19T13:00',
    },
  };
  const panel = (el: HTMLElement) =>
    el.querySelector('[data-testid="attendance-panel"]');
  const summary = (el: HTMLElement) =>
    el.querySelector('[data-testid="attendance-summary"]')?.textContent?.trim();
  const leadDays = (el: HTMLElement) =>
    el.querySelector<HTMLInputElement>('[data-testid="lead-days"]');
  const stepButton = (el: HTMLElement, label: string) =>
    el.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`);
  const hint = (el: HTMLElement) =>
    el.querySelector('[data-testid="invite-hint"]')?.textContent?.trim();
  const inviteNowField = (el: HTMLElement) =>
    el.querySelector('[data-testid="invite-now"]');
  const inviteNow = (el: HTMLElement) =>
    el.querySelector<HTMLInputElement>(
      '[data-testid="invite-now"] input[type="checkbox"]',
    );
  const leadDaysError = (el: HTMLElement) =>
    el.querySelector('[data-testid="lead-days-error"]');
  const saveButton = (el: HTMLElement) =>
    el.querySelector<HTMLButtonElement>('[data-testid="save"]');
  /** Saturday December 12, 2026, 10:00 club time (Paris, UTC+1). */
  const DECEMBER_12 = '2026-12-12T09:00:00Z';
  const modeToggle = (el: HTMLElement) =>
    el.querySelector('[data-testid="invitees-mode"]');
  const pickSelection = (el: HTMLElement) =>
    Array.from(
      el.querySelectorAll<HTMLButtonElement>(
        '[data-testid="invitees-mode"] button',
      ),
    )
      .find((b) => b.textContent?.trim() === 'Sélection')
      ?.click();
  const playerBoxes = (el: HTMLElement) =>
    el.querySelectorAll<HTMLInputElement>(
      'app-invitees-picker input[type="checkbox"]',
    );
  const playersUrl = (teamId: string) => `/api/events/teams/${teamId}/joueurs`;

  /** Runs `fn` at a fixed club time (Paris, UTC+2 in September). */
  function at<T>(utc: string, fn: () => T): T {
    vi.useFakeTimers({ now: new Date(utc), toFake: ['Date'] });
    try {
      return fn();
    } finally {
      vi.useRealTimers();
    }
  }

  it('le panneau propose 7 jours et Toute l’équipe par défaut', () => {
    const { c, el } = setup();
    expect(panel(el)?.textContent).toContain('Présences');
    expect(leadDays(el)?.value).toBe('7');
    expect(c['form'].controls.inviteesMode.value).toBe('team');
    expect(summary(el)).toBe('Toute l’équipe · 7 jours avant');
    expect(panel(el)?.textContent).toContain('Inviter');
    expect(panel(el)?.textContent).toContain('jours avant le début');
    expect(panel(el)?.textContent).toContain('Invités');
  });

  it('sélecteur de 1 à 365 : − grisé à 1, + grisé à 365 ; 0 et 366 affichent « Entre 1 et 365 jours. » et bloquent l’enregistrement', () => {
    const { c, fixture, el } = setup();
    stepButton(el, 'Un jour de plus')?.click();
    fixture.detectChanges();
    expect(c['form'].controls.inviteLeadDays.value).toBe(8);
    expect(summary(el)).toBe('Toute l’équipe · 8 jours avant');
    expect(leadDays(el)?.min).toBe('1');
    expect(leadDays(el)?.max).toBe('365');
    c['form'].controls.inviteLeadDays.setValue(1);
    fixture.detectChanges();
    expect(stepButton(el, 'Un jour de moins')?.disabled).toBe(true);
    expect(stepButton(el, 'Un jour de plus')?.disabled).toBe(false);
    expect(leadDaysError(el)).toBeNull();
    expect(leadDays(el)?.getAttribute('aria-invalid')).toBe('false');
    expect(leadDays(el)?.getAttribute('aria-describedby') ?? '').not.toContain(
      'lead-days-error',
    );
    c['form'].controls.inviteLeadDays.setValue(365);
    fixture.detectChanges();
    expect(stepButton(el, 'Un jour de plus')?.disabled).toBe(true);
    expect(stepButton(el, 'Un jour de moins')?.disabled).toBe(false);
    expect(c['form'].valid).toBe(true);
    for (const days of [0, 366]) {
      c['form'].controls.inviteLeadDays.setValue(days);
      fixture.detectChanges();
      expect(leadDaysError(el)?.textContent?.trim()).toBe(
        'Entre 1 et 365 jours.',
      );
      expect(leadDays(el)?.getAttribute('aria-invalid')).toBe('true');
      expect(
        leadDays(el)?.getAttribute('aria-describedby')?.split(' '),
      ).toContain(leadDaysError(el)?.id);
      expect(hint(el)).toBeUndefined();
      expect(c['form'].valid).toBe(false);
      expect(saveButton(el)?.disabled).toBe(true);
    }
  });

  it('création : case « Envoyer les convocations maintenant » décochée, délai 7', () => {
    const { el } = setup();
    expect(inviteNowField(el)?.textContent).toContain(
      'Envoyer les convocations maintenant',
    );
    expect(inviteNow(el)?.checked).toBe(false);
    expect(leadDays(el)?.value).toBe('7');
    expect(leadDays(el)?.disabled).toBe(false);
  });

  it('case cochée : −, + et champ désactivés, mention « Invitation dès l’enregistrement », résumé « tout de suite », corps inviteLeadDays 0', () => {
    at(DECEMBER_12, () => {
      const { fixture, http, el } = setup({ initialDate: '2027-03-20' });
      expect(hint(el)).toBe('Invitation le sam. 13 mars à 18:00');
      inviteNow(el)?.click();
      fixture.detectChanges();
      expect(inviteNow(el)?.checked).toBe(true);
      expect(stepButton(el, 'Un jour de moins')?.disabled).toBe(true);
      expect(stepButton(el, 'Un jour de plus')?.disabled).toBe(true);
      expect(leadDays(el)?.disabled).toBe(true);
      expect(hint(el)).toBe('Invitation dès l’enregistrement');
      expect(summary(el)).toBe('Toute l’équipe · tout de suite');
      expect(saveButton(el)?.disabled).toBe(false);
      saveButton(el)?.click();
      expect(http.expectOne('/api/events').request.body.inviteLeadDays).toBe(0);
    });
  });

  it('case décochée : le champ reprend sa valeur', () => {
    const { fixture, el } = setup();
    inviteNow(el)?.click();
    fixture.detectChanges();
    inviteNow(el)?.click();
    fixture.detectChanges();
    expect(inviteNow(el)?.checked).toBe(false);
    expect(leadDays(el)?.value).toBe('7');
    expect(leadDays(el)?.disabled).toBe(false);
    expect(stepButton(el, 'Un jour de moins')?.disabled).toBe(false);
    expect(summary(el)).toBe('Toute l’équipe · 7 jours avant');
  });

  it('match au 20 mars 2027 convoqué 98 jours avant : « Invitation le sam. 12 déc. à 14:00 »', () => {
    at(DECEMBER_12, () => {
      const { c, fixture, el } = setup();
      c['form'].controls.type.setValue('match');
      c['form'].controls.startsAt.setValue('2027-03-20T14:00');
      c['form'].controls.inviteLeadDays.setValue(98);
      fixture.detectChanges();
      expect(hint(el)).toBe('Invitation le sam. 12 déc. à 14:00');
      expect(c['form'].valid).toBe(true);
    });
  });

  it('modification d’un évènement non lancé enregistré à 0 : case cochée, champ à 7 désactivé', () => {
    const event: EventDto = {
      ...EVENT,
      invitation: plannedInvitation(EVENT.startsAt, 0),
    };
    const { c, http, el } = setup({ mode: 'edit', event });
    expect(inviteNow(el)?.checked).toBe(true);
    expect(leadDays(el)?.value).toBe('7');
    expect(leadDays(el)?.disabled).toBe(true);
    expect(summary(el)).toBe('Toute l’équipe · tout de suite');
    c['save']();
    expect(http.expectOne('/api/events/e1').request.body.inviteLeadDays).toBe(
      0,
    );
  });

  it('invitation lancée : ni case ni sélecteur, seulement « Invitation envoyée le … »', () => {
    const event: EventDto = {
      ...LAUNCHED,
      invitation: { ...LAUNCHED.invitation, leadDays: 0 },
    };
    const { c, el } = setup({ mode: 'edit', event });
    expect(c['showInviteNow']()).toBe(false);
    expect(inviteNow(el)).toBeNull();
    expect(leadDays(el)).toBeNull();
    expect(leadDaysError(el)).toBeNull();
    expect(hint(el)).toBeUndefined();
    expect(
      el.querySelector('[data-testid="invite-sent"]')?.textContent,
    ).toContain('Invitation envoyée le sam. 19 sept. à 13:00');
  });

  it('Répéter coché après la case : la case disparaît, le sélecteur se réactive, la série part avec 7', () => {
    const { c, fixture, http, el } = setup({ initialDate: '2026-09-02' });
    inviteNow(el)?.click();
    fixture.detectChanges();
    expect(inviteNow(el)?.checked).toBe(true);
    el.querySelector<HTMLInputElement>(
      '[data-testid="repeat-fields"] input[type="checkbox"]',
    )?.click();
    c['weekdays'].set([1, 3]);
    c['until'].set('2027-06-30');
    fixture.detectChanges();
    expect(inviteNow(el)).toBeNull();
    expect(leadDays(el)?.disabled).toBe(false);
    expect(leadDays(el)?.value).toBe('7');
    expect(summary(el)).toBe('Toute l’équipe · 7 jours avant');
    c['save']();
    expect(
      http.expectOne('/api/events/series').request.body.inviteLeadDays,
    ).toBe(7);
  });

  it('séance d’une série enregistrée à 0 : pas de case, champ à 7, enregistrable', () => {
    const session: EventDto = {
      id: 'e9',
      teamId: 't1',
      type: 'entrainement',
      title: null,
      startsAt: '2027-01-13T18:00',
      endsAt: '2027-01-13T19:30',
      meetingAt: null,
      location: 'Stade',
      notes: null,
      isPrivate: false,
      seriesId: 's1',
      invitation: plannedInvitation('2027-01-13T18:00', 0),
      createdAt: '',
      updatedAt: '',
    };
    const { c, fixture, http, el } = setup({ mode: 'edit', event: session });
    http.expectOne('/api/events/e9/suivantes').flush({
      count: 3,
      firstStartsAt: '2027-01-13T18:00',
      lastStartsAt: '2027-01-27T18:00',
      hasStatuses: false,
    });
    fixture.detectChanges();
    expect(inviteNow(el)).toBeNull();
    expect(leadDays(el)?.value).toBe('7');
    expect(leadDays(el)?.disabled).toBe(false);
    expect(c['form'].valid).toBe(true);
    expect(saveButton(el)?.disabled).toBe(false);
    c['save']();
    expect(http.expectOne('/api/events/e9').request.body.inviteLeadDays).toBe(
      7,
    );
  });

  it('la ligne d’aide donne la date réelle d’envoi', () => {
    at('2026-09-01T10:00:00Z', () => {
      const { c, fixture, el } = setup();
      expect(hint(el)).toBe('Invitation le sam. 19 sept. à 18:00');
      c['form'].controls.inviteLeadDays.setValue(30);
      fixture.detectChanges();
      expect(hint(el)).toBe('Invitation dès l’enregistrement');
    });
  });

  it('un bureau admin non coach ne voit que le délai', () => {
    const { c, http, el } = setup(
      { teams: TEAMS.map((t) => ({ ...t, coached: false })) },
      ['bureau-admin'],
    );
    expect(leadDays(el)?.value).toBe('7');
    expect(modeToggle(el)).toBeNull();
    expect(panel(el)?.textContent).not.toContain('Invités');
    expect(summary(el)).toBe('7 jours avant');
    c['save']();
    const body = http.expectOne('/api/events').request.body;
    expect(body.inviteLeadDays).toBe(7);
    expect('inviteesMode' in body).toBe(false);
    expect('inviteeIds' in body).toBe(false);
  });

  it('la sélection se coche parmi les joueurs de l’équipe, changer d’équipe la vide', () => {
    const { c, fixture, http, el } = setup();
    pickSelection(el);
    fixture.detectChanges();
    http.expectOne(playersUrl('t1')).flush({ players: PLAYERS });
    fixture.detectChanges();
    expect(el.textContent).toContain('Joueurs de l’équipe U13 · 0 / 2');
    expect(playerBoxes(el)).toHaveLength(2);
    playerBoxes(el)[0].click();
    fixture.detectChanges();
    expect(c['form'].controls.inviteeIds.value).toEqual(['u1']);
    expect(summary(el)).toBe('Sélection de 1 · 7 jours avant');

    c['form'].controls.teamId.setValue('t2');
    fixture.detectChanges();
    http.expectOne(playersUrl('t2')).flush({ players: [PLAYERS[1]] });
    fixture.detectChanges();
    expect(c['form'].controls.inviteeIds.value).toEqual([]);
    expect(el.textContent).toContain('Joueurs de l’équipe U15 · 0 / 1');
    expect(summary(el)).toBe('Sélection de 0 · 7 jours avant');
    c['save']();
    expect(http.expectOne('/api/events').request.body).toMatchObject({
      teamId: 't2',
      inviteesMode: 'selection',
      inviteeIds: [],
    });
  });

  it('une série envoie délai, mode et sélection', () => {
    const { c, fixture, http, el } = setup({ initialDate: '2026-09-02' });
    el.querySelector<HTMLInputElement>(
      '[data-testid="repeat-fields"] input[type="checkbox"]',
    )?.click();
    fixture.detectChanges();
    c['weekdays'].set([1, 3]);
    c['until'].set('2027-06-30');
    c['form'].controls.inviteLeadDays.setValue(3);
    pickSelection(el);
    fixture.detectChanges();
    http.expectOne(playersUrl('t1')).flush({ players: PLAYERS });
    fixture.detectChanges();
    playerBoxes(el)[1].click();
    fixture.detectChanges();
    c['save']();
    expect(http.expectOne('/api/events/series').request.body).toMatchObject({
      inviteLeadDays: 3,
      inviteesMode: 'selection',
      inviteeIds: ['u2'],
    });
  });

  it('en modification avant lancement, le coach retrouve mode et sélection', () => {
    const event: EventDto = {
      ...EVENT,
      invitation: {
        ...plannedInvitation(EVENT.startsAt, 5, 'selection'),
      },
    };
    const { c, fixture, http, el } = setup({ mode: 'edit', event });
    http.expectOne('/api/events/e1/presences').flush({
      attendance: {
        invitation: event.invitation,
        invitees: [{ ...PLAYERS[1], status: null }],
        answers: [],
        coach: { teamPlayers: PLAYERS },
      },
      summary: null,
    });
    fixture.detectChanges();
    expect(leadDays(el)?.value).toBe('5');
    expect(c['form'].controls.inviteesMode.value).toBe('selection');
    expect(c['form'].controls.inviteeIds.value).toEqual(['u2']);
    expect(summary(el)).toBe('Sélection de 1 · 5 jours avant');
    expect(playerBoxes(el)[1].checked).toBe(true);
  });

  describe('sélection prévue pas encore chargée', () => {
    const SELECTED: EventDto = {
      ...EVENT,
      invitation: plannedInvitation(EVENT.startsAt, 7, 'selection'),
    };
    const failPrefill = (http: HttpTestingController) =>
      http
        .expectOne('/api/events/e1/presences')
        .flush(
          { error: { code: 'INTERNAL', message: 'x' } },
          { status: 500, statusText: 'Erreur' },
        );

    it('après un échec de /presences, enregistrer n’envoie ni mode ni sélection', () => {
      const { c, http } = setup({ mode: 'edit', event: SELECTED });
      failPrefill(http);
      c['form'].patchValue({ title: 'Autre titre' });
      c['save']();
      const body = http.expectOne('/api/events/e1').request.body;
      expect('inviteesMode' in body).toBe(false);
      expect('inviteeIds' in body).toBe(false);
      expect(body.inviteLeadDays).toBe(7);
    });

    it('pendant le chargement, enregistrer n’envoie ni mode ni sélection', () => {
      const { c, http } = setup({ mode: 'edit', event: SELECTED });
      c['save']();
      const body = http.expectOne('/api/events/e1').request.body;
      expect('inviteesMode' in body).toBe(false);
      expect('inviteeIds' in body).toBe(false);
    });

    it('après un échec, repasser en Sélection relance le préremplissage', () => {
      const { c, fixture, http } = setup({ mode: 'edit', event: SELECTED });
      failPrefill(http);
      c['form'].controls.inviteesMode.setValue('team');
      c['form'].controls.inviteesMode.setValue('selection');
      fixture.detectChanges();
      http.expectNone(playersUrl('t2'));
      http.expectOne('/api/events/e1/presences').flush({
        attendance: {
          invitation: SELECTED.invitation,
          invitees: [{ ...PLAYERS[0], status: null }],
          answers: [],
          coach: { teamPlayers: PLAYERS },
        },
        summary: null,
      });
      c['save']();
      expect(http.expectOne('/api/events/e1').request.body).toMatchObject({
        inviteesMode: 'selection',
        inviteeIds: ['u1'],
      });
    });

    it('un passage explicite à Toute l’équipe est envoyé même sans sélection chargée', () => {
      const { c, http } = setup({ mode: 'edit', event: SELECTED });
      failPrefill(http);
      c['form'].controls.inviteesMode.setValue('team');
      c['save']();
      expect(http.expectOne('/api/events/e1').request.body).toMatchObject({
        inviteesMode: 'team',
      });
    });

    it('changer d’équipe repart d’une sélection vide, envoyée', () => {
      const { c, http } = setup({ mode: 'edit', event: SELECTED });
      failPrefill(http);
      c['form'].controls.teamId.setValue('t1');
      http.expectOne(playersUrl('t1')).flush({ players: PLAYERS });
      c['save']();
      expect(http.expectOne('/api/events/e1').request.body).toMatchObject({
        teamId: 't1',
        inviteesMode: 'selection',
        inviteeIds: [],
      });
    });
  });

  it('une fois lancée, le délai s’affiche en lecture', () => {
    const { c, http, el } = setup({ mode: 'edit', event: LAUNCHED });
    http.expectNone('/api/events/e1/presences');
    expect(panel(el)?.textContent).toContain(
      'Invitation envoyée le sam. 19 sept. à 13:00',
    );
    expect(leadDays(el)).toBeNull();
    expect(modeToggle(el)).toBeNull();
    c['save']();
    const body = http.expectOne('/api/events/e1').request.body;
    expect('inviteLeadDays' in body).toBe(false);
    expect('inviteesMode' in body).toBe(false);
  });

  it('reporter un évènement lancé qui a des réponses propose le choix', () => {
    at('2026-09-20T08:00:00Z', () => {
      const closed = new Subject<boolean>();
      const dialogOpen = vi.fn().mockReturnValue({ afterClosed: () => closed });
      const { c, http, close } = setup(
        { mode: 'edit', event: LAUNCHED, hasStatuses: true },
        ['coach'],
        dialogOpen,
      );
      c['form'].patchValue({
        startsAt: '2026-09-27T10:00',
        endsAt: '2026-09-27T12:00',
        meetingAt: '',
      });
      c['save']();
      http.expectNone('/api/events/e1');
      expect(dialogOpen).toHaveBeenCalledTimes(1);
      const data = dialogOpen.mock.calls[0][1].data;
      expect(data.title).toBe('Réponses déjà données');
      expect(data.meta).toBe(
        'Match U15 · désormais dimanche 27 septembre, 10:00',
      );
      const reset = data.choice.options.find(
        (o: { key: string }) => o.key === 'reset',
      );
      reset.action().subscribe();
      const req = http.expectOne('/api/events/e1');
      expect(req.request.method).toBe('PUT');
      expect(req.request.body.responses).toBe('reset');
      const updated = { ...LAUNCHED, startsAt: '2026-09-27T10:00' };
      req.flush({ event: updated });
      closed.next(true);
      closed.complete();
      expect(close).toHaveBeenCalledWith({ kind: 'updated', event: updated });
    });
  });

  it('reporter dans le futur un évènement lancé déjà commencé qui a des réponses propose le choix', () => {
    at('2026-09-30T08:00:00Z', () => {
      const dialogOpen = vi
        .fn()
        .mockReturnValue({ afterClosed: () => of(false) });
      const { c, http } = setup(
        { mode: 'edit', event: LAUNCHED, hasStatuses: true },
        ['coach'],
        dialogOpen,
      );
      c['form'].patchValue({
        startsAt: '2026-10-04T10:00',
        endsAt: '2026-10-04T12:00',
        meetingAt: '',
      });
      c['save']();
      http.expectNone('/api/events/e1');
      expect(dialogOpen).toHaveBeenCalledTimes(1);
    });
  });

  it.each([
    [
      'sans réponse',
      '2026-09-20T08:00:00Z',
      LAUNCHED,
      false,
      { startsAt: '2026-09-26T14:00' },
    ],
    [
      'sans lancement',
      '2026-09-20T08:00:00Z',
      EVENT,
      true,
      { startsAt: '2026-09-26T14:00' },
    ],
    [
      'évènement passé',
      '2026-09-30T08:00:00Z',
      LAUNCHED,
      true,
      { location: 'Gymnase' },
    ],
    [
      'titre seul',
      '2026-09-20T08:00:00Z',
      LAUNCHED,
      true,
      { title: 'Autre titre', notes: 'Note', isPrivate: true },
    ],
  ])(
    'sans réponse, sans lancement, évènement passé ou titre seul : pas de choix (%s)',
    (_label, now, event, hasStatuses, patch) => {
      at(now, () => {
        const dialogOpen = vi.fn();
        const { c, http, close } = setup(
          { mode: 'edit', event, hasStatuses },
          ['coach'],
          dialogOpen,
        );
        c['form'].patchValue(patch);
        c['save']();
        expect(dialogOpen).not.toHaveBeenCalled();
        const req = http.expectOne('/api/events/e1');
        expect(req.request.method).toBe('PUT');
        expect('responses' in req.request.body).toBe(false);
        req.flush({ event });
        expect(close).toHaveBeenCalledWith({ kind: 'updated', event });
      });
    },
  );

  it('le choix est proposé à tout modificateur, bureau admin non coach compris', () => {
    at('2026-09-20T08:00:00Z', () => {
      const dialogOpen = vi
        .fn()
        .mockReturnValue({ afterClosed: () => of(false) });
      const { c, http } = setup(
        {
          mode: 'edit',
          event: LAUNCHED,
          hasStatuses: true,
          teams: TEAMS.map((t) => ({ ...t, coached: false })),
        },
        ['bureau-admin'],
        dialogOpen,
      );
      c['form'].patchValue({ location: 'Gymnase' });
      c['save']();
      expect(dialogOpen).toHaveBeenCalledTimes(1);
      expect(dialogOpen.mock.calls[0][1].data.title).toBe(
        'Réponses déjà données',
      );
      http.expectNone('/api/events/e1');
    });
  });

  it('annuler le choix n’enregistre rien et garde le dialogue ouvert', () => {
    at('2026-09-20T08:00:00Z', () => {
      const dialogOpen = vi
        .fn()
        .mockReturnValue({ afterClosed: () => of(false) });
      const { c, http, close } = setup(
        { mode: 'edit', event: LAUNCHED, hasStatuses: true },
        ['coach'],
        dialogOpen,
      );
      c['form'].patchValue({ location: 'Gymnase' });
      c['save']();
      expect(dialogOpen).toHaveBeenCalledTimes(1);
      http.expectNone('/api/events/e1');
      expect(close).not.toHaveBeenCalled();
      expect(c['saving']()).toBe(false);
    });
  });

  it('cette séance et les suivantes : un seul choix', () => {
    const session: EventDto = {
      id: 'e9',
      teamId: 't1',
      type: 'entrainement',
      title: null,
      startsAt: '2027-01-13T18:00',
      endsAt: '2027-01-13T19:30',
      meetingAt: null,
      location: 'Stade',
      notes: null,
      isPrivate: false,
      seriesId: 's1',
      invitation: {
        ...plannedInvitation('2027-01-13T18:00'),
        launchedAt: '2027-01-06T18:00',
      },
      createdAt: '',
      updatedAt: '',
    };
    at('2027-01-08T08:00:00Z', () => {
      const closed = new Subject<boolean>();
      const dialogOpen = vi.fn().mockReturnValue({ afterClosed: () => closed });
      const { c, fixture, http, el, close } = setup(
        { mode: 'edit', event: session, hasStatuses: false },
        ['coach'],
        dialogOpen,
      );
      http.expectOne('/api/events/e9/suivantes').flush({
        count: 3,
        firstStartsAt: '2027-01-13T18:00',
        lastStartsAt: '2027-01-27T18:00',
        hasStatuses: true,
      });
      fixture.detectChanges();
      expect(leadDays(el)).toBeNull();
      el.querySelectorAll<HTMLInputElement>(
        '[data-testid="scope"] input[type="radio"]',
      )[1].click();
      fixture.detectChanges();
      // Launched, yet the following sessions still offer delay and invitees.
      expect(leadDays(el)).not.toBeNull();
      expect(leadDays(el)?.disabled).toBe(false);
      expect(modeToggle(el)).not.toBeNull();
      // The opened session is launched: no send date to announce.
      expect(hint(el)).toBeUndefined();
      c['form'].controls.followingTimes.controls.startTime.setValue('18:30');
      c['save']();
      expect(dialogOpen).toHaveBeenCalledTimes(1);
      http.expectNone('/api/events/e9/suivantes');
      const data = dialogOpen.mock.calls[0][1].data;
      data.choice.options
        .find((o: { key: string }) => o.key === 'keep')
        .action()
        .subscribe();
      const req = http.expectOne('/api/events/e9/suivantes');
      expect(req.request.method).toBe('PUT');
      expect(req.request.body).toMatchObject({
        startsAt: '2027-01-13T18:30',
        responses: 'keep',
        inviteLeadDays: 7,
        inviteesMode: 'team',
      });
      req.flush({ event: session });
      closed.next(true);
      expect(close).toHaveBeenCalledWith({ kind: 'updated', event: session });
    });
  });
});

describe('EventDialog — ouverture aux officiels', () => {
  const ADMIN = ['coach', 'officiel-admin'];

  function createMatch(roles: string[] = ADMIN) {
    const s = setup({ initialDate: '2027-02-20' }, roles);
    s.c['form'].controls.teamId.setValue('t2');
    s.c['form'].controls.type.setValue('match');
    s.fixture.detectChanges();
    const q = (id: string) =>
      s.el.querySelector<HTMLElement>(`[data-testid="${id}"]`);
    const summary = () =>
      q('officials-summary')?.textContent?.replace(/\s+/g, ' ').trim();
    const type = (text: string) => {
      const input = q('opening-days') as HTMLInputElement;
      input.value = text;
      input.dispatchEvent(new Event('input'));
      s.fixture.detectChanges();
    };
    const saveDisabled = () => (q('save') as HTMLButtonElement).disabled;
    return { ...s, q, summary, type, saveDisabled };
  }

  it('panneau « Officiels » : délai pré-rempli à 15, résumé et corps avec le délai', () => {
    const { c, http, q, summary } = createMatch();
    expect((q('opening-days') as HTMLInputElement).value).toBe('15');
    expect(q('opening-now')).not.toBeNull();
    expect(summary()).toBe('2 AF1 · 1 SF1 — défaut U15 · 15 jours avant');
    c['save']();
    expect(http.expectOne('/api/events').request.body.officialsLeadDays).toBe(
      15,
    );
  });

  it('« Ouvrir maintenant » : délai 0, « tout de suite » au résumé', () => {
    const { c, http, q, summary, fixture } = createMatch();
    q('opening-now')?.querySelector('input')?.click();
    fixture.detectChanges();
    expect(summary()).toContain('· tout de suite');
    c['save']();
    expect(http.expectOne('/api/events').request.body.officialsLeadDays).toBe(
      0,
    );
  });

  it('délai hors bornes : enregistrement bloqué, sauf si le match devient un entraînement', () => {
    const { c, type, saveDisabled, fixture } = createMatch();
    type('400');
    expect(saveDisabled()).toBe(true);
    c['form'].controls.type.setValue('entrainement');
    fixture.detectChanges();
    expect(saveDisabled()).toBe(false);
  });

  it('coach : ni délai ni ouverture immédiate, rien dans le corps', () => {
    const { c, http, q } = createMatch(['coach']);
    expect(q('opening-days')).toBeNull();
    c['save']();
    expect(
      'officialsLeadDays' in http.expectOne('/api/events').request.body,
    ).toBe(false);
  });
});
