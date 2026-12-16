import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { OverlayContainer } from '@angular/cdk/overlay';
import { TestBed, type ComponentFixture } from '@angular/core/testing';
import {
  MAT_DIALOG_DATA,
  MatDialogRef,
  type MatDialog,
} from '@angular/material/dialog';
import { MatTooltip } from '@angular/material/tooltip';
import { By } from '@angular/platform-browser';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { EMPTY, of } from 'rxjs';
import { vi } from 'vitest';
import {
  formatEuros,
  type ExpenseFormOptionsResponse,
  type ExpenseReportDetailDto,
  type ExpenseTicketDto,
} from '@pumas/shared-contracts';
import { API_BASE_URL } from '../../core/auth/api-base-url';
import { AuthService } from '../../core/auth/auth.service';
import { SnackService } from '../snack-bar/snack.service';
import {
  ExpenseReportDialog,
  openExpenseReportDialog,
  type ExpenseReportDialogData,
} from './expense-report-dialog';
import {
  LINES_MAX_MESSAGE,
  STORAGE_FULL_MESSAGE,
  TICKETS_MAX_MESSAGE,
} from './expense-messages';
import { reduceImage } from './image-reduction';

vi.mock('./image-reduction', () => ({
  reduceImage: vi.fn(async (file: File) => file),
}));

const OPTIONS_URL = (teamId: string) =>
  `/api/expense-reports/form-options?teamId=${teamId}`;
const CLUB_OPTIONS_URL = '/api/expense-reports/form-options';

const OPTIONS: ExpenseFormOptionsResponse = {
  matches: [
    {
      id: 'm1',
      startsAt: '2026-11-22T14:00',
      location: 'Stade municipal, Oloron-Sainte-Marie',
    },
    { id: 'm2', startsAt: '2026-10-17T15:00', location: 'Stade Girouette' },
  ],
  payees: [
    {
      userId: 'me',
      firstName: 'Laurent',
      lastName: 'Etcheverry',
      group: 'coaches',
    },
    {
      userId: 'darrigrand',
      firstName: 'Marc',
      lastName: 'Darrigrand',
      group: 'coaches',
    },
    {
      userId: 'haurie',
      firstName: 'Pierre',
      lastName: 'Haurie',
      group: 'parents',
    },
  ],
};

const TEAMS = [
  { id: 't1', name: 'U15' },
  { id: 't2', name: 'U12' },
];

const TICKET = (id: string, fileName: string): ExpenseTicketDto => ({
  id,
  fileName,
  format: fileName.endsWith('.pdf') ? 'pdf' : 'jpg',
  sizeBytes: 1000,
});

const REPORT: ExpenseReportDetailDto = {
  id: 'r1',
  teamId: 't1',
  teamName: 'U15',
  place: 'Stade municipal, Oloron-Sainte-Marie',
  tripDate: '2026-11-22',
  match: OPTIONS.matches[0],
  payeeUserId: 'darrigrand',
  payeeName: 'Marc Darrigrand',
  createdByName: 'Laurent Etcheverry',
  createdById: 'u1',
  purpose: null,
  createdAt: '2026-11-23T08:00:00.000Z',
  totalCents: 1740,
  state: 'unpaid',
  paidOn: null,
  paidByName: null,
  exportedOn: null,
  ticketCount: 2,
  lines: [
    { type: 'fuel', otherLabel: null, amountCents: 1240, comment: null },
    { type: 'other', otherLabel: 'Parking', amountCents: 500, comment: 'Gare' },
  ],
  tickets: [TICKET('k1', 'IMG_2041.jpg'), TICKET('k2', 'peage.pdf')],
};

/** Controller of the last dialog set up, verified after each test. */
let lastHttp: HttpTestingController | null = null;

async function setup(data: Partial<ExpenseReportDialogData> = {}) {
  const close = vi.fn();
  const show = vi.fn(() => EMPTY);
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    imports: [ExpenseReportDialog],
    providers: [
      provideHttpClient(),
      provideHttpClientTesting(),
      provideNoopAnimations(),
      { provide: API_BASE_URL, useValue: '/api' },
      {
        provide: MAT_DIALOG_DATA,
        useValue: {
          scope: 'coach',
          teams: [TEAMS[0]],
          report: null,
          storageFull: false,
          ...data,
        } satisfies ExpenseReportDialogData,
      },
      { provide: MatDialogRef, useValue: { close, disableClose: true } },
      {
        provide: AuthService,
        useValue: {
          currentUser: () => ({
            id: 'me',
            firstName: 'Laurent',
            lastName: 'Etcheverry',
          }),
        },
      },
      { provide: SnackService, useValue: { show } },
    ],
  });
  const fixture = TestBed.createComponent(ExpenseReportDialog);
  fixture.detectChanges();
  await fixture.whenStable();
  fixture.detectChanges();
  lastHttp = TestBed.inject(HttpTestingController);
  return {
    fixture,
    http: lastHttp,
    close,
    show,
    el: fixture.nativeElement as HTMLElement,
  };
}

/** Coach, single team: options served. */
async function ready(data: Partial<ExpenseReportDialogData> = {}) {
  const ctx = await setup(data);
  const teamId = data.report?.teamId ?? 't1';
  ctx.http.expectOne(OPTIONS_URL(teamId)).flush(OPTIONS);
  await settle(ctx.fixture);
  return ctx;
}

async function settle(fixture: ComponentFixture<unknown>): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve));
  fixture.detectChanges();
  await fixture.whenStable();
  fixture.detectChanges();
}

const text = (el: Element | null | undefined) =>
  (el?.textContent ?? '').replace(/\s+/g, ' ').trim();

const legends = (el: HTMLElement) =>
  Array.from(el.querySelectorAll('legend')).map(text);

const save = (el: HTMLElement) =>
  el.querySelector<HTMLButtonElement>('[data-testid="save"]');

const exit = (el: HTMLElement) =>
  Array.from(el.querySelectorAll<HTMLButtonElement>('button')).find(
    (b) => text(b) === 'Annuler',
  );

const control = <T extends Element = HTMLInputElement>(
  el: HTMLElement,
  name: string,
) => Array.from(el.querySelectorAll<T & Element>(`[formcontrolname=${name}]`));

const selectText = (select: Element | undefined) =>
  text(select?.querySelector('.mat-mdc-select-value'));

async function openSelect(
  fixture: ComponentFixture<unknown>,
  select: Element | undefined,
): Promise<HTMLElement[]> {
  select
    ?.querySelector<HTMLElement>('.mat-mdc-select-trigger')
    ?.dispatchEvent(new MouseEvent('click'));
  fixture.detectChanges();
  await fixture.whenStable();
  fixture.detectChanges();
  return Array.from(
    TestBed.inject(OverlayContainer)
      .getContainerElement()
      .querySelectorAll<HTMLElement>('mat-option'),
  );
}

async function pick(
  fixture: ComponentFixture<unknown>,
  select: Element | undefined,
  label: string,
): Promise<void> {
  const options = await openSelect(fixture, select);
  const option = options.find((o) => text(o) === label);
  if (!option) throw new Error(`No option "${label}"`);
  option.click();
  fixture.detectChanges();
  await fixture.whenStable();
  fixture.detectChanges();
}

function typeIn(
  fixture: ComponentFixture<unknown>,
  input: HTMLInputElement | undefined,
  value: string,
): void {
  if (!input) throw new Error('No input');
  input.value = value;
  input.dispatchEvent(new Event('input'));
  input.dispatchEvent(new Event('blur'));
  fixture.detectChanges();
}

async function addFile(
  fixture: ComponentFixture<unknown>,
  el: HTMLElement,
  file: File,
): Promise<void> {
  const input = el.querySelector<HTMLInputElement>('input[type=file]');
  if (!input) throw new Error('No file input');
  Object.defineProperty(input, 'files', { value: [file], configurable: true });
  input.dispatchEvent(new Event('change'));
  await settle(fixture);
}

const photo = (name: string) =>
  new File(['jpeg'], name, { type: 'image/jpeg' });

const tooltipOf = (fixture: ComponentFixture<unknown>, selector: string) =>
  fixture.debugElement.query(By.css(selector)).injector.get(MatTooltip).message;

/** Valid note: m1 picked, first line "Essence 12,40". */
async function filled(data: Partial<ExpenseReportDialogData> = {}) {
  const ctx = await ready(data);
  const { fixture, el } = ctx;
  await pick(
    fixture,
    control(el, 'eventId')[0],
    'Dim. 22 nov. · Stade municipal, Oloron-Sainte-Marie',
  );
  await pick(fixture, control(el, 'type')[0], 'Essence');
  typeIn(fixture, control(el, 'amount')[0], '12,40');
  return ctx;
}

afterEach(() => {
  lastHttp?.verify();
  lastHttp = null;
  vi.mocked(reduceImage).mockClear();
});

describe('ExpenseReportDialog — formulaire', () => {
  it('nouvelle note : en-tête, blocs et valeurs par défaut', async () => {
    const { el, http } = await setup();
    expect(text(el.querySelector('.app-dialog__kicker'))).toBe(
      'Notes de frais',
    );
    expect(text(el.querySelector('h2'))).toBe('Nouvelle note');
    expect(legends(el)).toEqual([
      'Déplacement',
      'Dépenses 1',
      'Tickets 0 / 10',
    ]);
    expect(selectText(control(el, 'type')[0])).toBe('Choisir…');
    expect(control(el, 'amount')[0]?.value).toBe('');
    expect(selectText(control(el, 'teamId')[0])).toBe('U15');
    http.expectOne(OPTIONS_URL('t1')).flush(OPTIONS);

    const several = await setup({ teams: TEAMS });
    expect(selectText(control(several.el, 'teamId')[0])).toBe('');
    several.http.expectNone((r) => r.url.includes('form-options'));
  });

  it('avertissement sur les tickets originaux en tête du formulaire, en création comme en modification', async () => {
    const expected =
      'Les tickets joints ne remplacent pas les originaux. Aucun remboursement ne sera fait tant que le bureau ne les aura pas reçus.';
    const expectWarning = (el: HTMLElement) => {
      const warning = el.querySelector('[data-testid="originals-warning"]');
      expect(el.querySelector('form > :first-child')).toBe(warning);
      expect(warning?.id).toBe('expense-originals-warning');
      expect(text(warning?.querySelector('p'))).toBe(expected);
      expect(text(warning?.querySelector('strong'))).toBe(
        'Les tickets joints ne remplacent pas les originaux.',
      );
      expect(warning?.getAttribute('role')).toBeNull();
      const icon = warning?.querySelector('mat-icon');
      expect(text(icon)).toBe('warning');
      expect(icon?.getAttribute('aria-hidden')).toBe('true');
    };

    const creation = await setup();
    expectWarning(creation.el);
    creation.http.expectOne(OPTIONS_URL('t1')).flush(OPTIONS);

    const edition = await ready({ report: REPORT });
    expectWarning(edition.el);
  });

  it('en portée coach, le coach est la personne par défaut, suffixée (vous)', async () => {
    const { fixture, el } = await ready();
    const payee = control(el, 'payee')[0];
    expect(selectText(payee)).toBe('Laurent Etcheverry (vous)');
    const options = await openSelect(fixture, payee);
    expect(options.map(text)).toEqual([
      'Laurent Etcheverry (vous)',
      'Marc Darrigrand',
      'Pierre Haurie',
      'Autre personne…',
    ]);
    expect(
      Array.from(
        TestBed.inject(OverlayContainer)
          .getContainerElement()
          .querySelectorAll('.mat-mdc-optgroup-label'),
      ).map(text),
    ).toEqual(['Coachs', 'Parents']);
  });

  it('les groupes du coach suivent l’ordre Coachs, Joueurs, Parents', async () => {
    const { fixture, el, http } = await setup();
    http.expectOne(OPTIONS_URL('t1')).flush({
      ...OPTIONS,
      payees: [
        ...OPTIONS.payees.slice().reverse(),
        {
          userId: 'lassalle',
          firstName: 'Julie',
          lastName: 'Lassalle',
          group: 'players',
        },
      ],
    });
    fixture.detectChanges();
    await openSelect(fixture, control(el, 'payee')[0]);
    expect(
      Array.from(
        TestBed.inject(OverlayContainer)
          .getContainerElement()
          .querySelectorAll('.mat-mdc-optgroup-label'),
      ).map(text),
    ).toEqual(['Coachs', 'Joueurs', 'Parents']);
  });

  it('en portée bureau, personne n’est présélectionnée', async () => {
    const { fixture, el, http } = await setup({ scope: 'bureau' });
    http.expectOne(OPTIONS_URL('t1')).flush({
      matches: [],
      payees: OPTIONS.payees.map((p) => ({ ...p, group: 'accounts' })),
    });
    fixture.detectChanges();
    const payee = control(el, 'payee')[0];
    expect(selectText(payee)).toBe('');
    const options = await openSelect(fixture, payee);
    expect(
      Array.from(
        TestBed.inject(OverlayContainer)
          .getContainerElement()
          .querySelectorAll('.mat-mdc-optgroup-label'),
      ).map(text),
    ).toEqual(['Tous les comptes majeurs']);
    expect(options.map(text).slice(-1)).toEqual(['Autre personne…']);
  });

  it('choisir un match pré-remplit le lieu et la date, qui restent modifiables', async () => {
    const { fixture, el } = await ready();
    const options = await openSelect(fixture, control(el, 'eventId')[0]);
    expect(options.map(text)).toEqual([
      'Aucun match',
      'Dim. 22 nov. · Stade municipal, Oloron-Sainte-Marie',
      'Sam. 17 oct. · Stade Girouette',
    ]);
    options[1]?.click();
    fixture.detectChanges();
    const place = control(el, 'place')[0];
    const date = control(el, 'tripDate')[0];
    expect(place?.value).toBe('Stade municipal, Oloron-Sainte-Marie');
    expect(date?.value).toBe('2026-11-22');
    expect(date?.type).toBe('date');
    typeIn(fixture, place, 'Oloron');
    expect(place?.disabled).toBe(false);
    expect(place?.value).toBe('Oloron');
  });

  it('« Aucun match » ne les efface pas', async () => {
    const { fixture, el } = await filled();
    await pick(fixture, control(el, 'eventId')[0], 'Aucun match');
    expect(control(el, 'place')[0]?.value).toBe(
      'Stade municipal, Oloron-Sainte-Marie',
    );
    expect(control(el, 'tripDate')[0]?.value).toBe('2026-11-22');
  });

  it('changer d’équipe efface le match, recharge les options et remet le coach', async () => {
    const { fixture, el, http } = await setup({ teams: TEAMS });
    await pick(fixture, control(el, 'teamId')[0], 'U15');
    http.expectOne(OPTIONS_URL('t1')).flush(OPTIONS);
    fixture.detectChanges();
    await pick(
      fixture,
      control(el, 'eventId')[0],
      'Sam. 17 oct. · Stade Girouette',
    );
    await pick(fixture, control(el, 'payee')[0], 'Pierre Haurie');

    await pick(fixture, control(el, 'teamId')[0], 'U12');
    http.expectOne(OPTIONS_URL('t2')).flush(OPTIONS);
    await settle(fixture);
    expect(selectText(control(el, 'eventId')[0])).toBe('Aucun match');
    expect(selectText(control(el, 'payee')[0])).toBe(
      'Laurent Etcheverry (vous)',
    );
  });

  it('« Autre personne… » ouvre le champ libre', async () => {
    const { fixture, el } = await filled();
    expect(
      el.querySelector('[aria-label="Nom de la personne à rembourser"]'),
    ).toBeNull();
    await pick(fixture, control(el, 'payee')[0], 'Autre personne…');
    const name = el.querySelector<HTMLInputElement>(
      '[aria-label="Nom de la personne à rembourser"]',
    );
    expect(name?.placeholder).toBe('Prénom Nom');
    expect(save(el)?.disabled).toBe(true);
    typeIn(fixture, name ?? undefined, 'Julie Lassalle');
    expect(save(el)?.disabled).toBe(false);
  });

  it('le type se choisit dans la liste', async () => {
    const { fixture, el } = await ready();
    const options = await openSelect(fixture, control(el, 'type')[0]);
    expect(options.map(text)).toEqual([
      'Choisir…',
      'Autoroute',
      'Location',
      'Essence',
      'Hôtel',
      'Autre…',
    ]);
  });

  it('« Autre… » ouvre le champ « Type de dépense * »', async () => {
    const { fixture, el } = await filled();
    expect(save(el)?.disabled).toBe(false);
    await pick(fixture, control(el, 'type')[0], 'Autre…');
    const other = control(el, 'otherLabel')[0];
    expect(other?.placeholder).toBe('Parking, repas, péage de pont…');
    expect(
      text(other?.closest('mat-form-field')?.querySelector('mat-label')),
    ).toContain('Type de dépense');
    expect(save(el)?.disabled).toBe(true);
    typeIn(fixture, other, '');
    expect(el.textContent).toContain('Précisez le type.');

    await pick(fixture, control(el, 'type')[0], 'Essence');
    expect(control(el, 'otherLabel')).toEqual([]);
    expect(save(el)?.disabled).toBe(false);
  });

  it('le total suit la saisie', async () => {
    const { fixture, el } = await filled();
    el.querySelector<HTMLButtonElement>('[data-testid="add-line"]')?.click();
    fixture.detectChanges();
    typeIn(fixture, control(el, 'amount')[1], '38,50');
    const note = el.querySelector('[appDialogNote]');
    expect(text(note)).toContain('Total');
    expect(note?.textContent).toContain(formatEuros(5090));
  });

  it('un montant invalide est signalé et bloque l’enregistrement', async () => {
    const { fixture, el } = await filled();
    const amount = control(el, 'amount')[0];
    expect(amount?.getAttribute('inputmode')).toBe('decimal');
    expect(amount?.placeholder).toBe('0,00');

    for (const bad of ['-5', '12,345', 'abc', '12,3,4']) {
      typeIn(fixture, amount, bad);
      expect(el.textContent).toContain('Montant invalide');
      expect(amount?.getAttribute('aria-invalid')).toBe('true');
      expect(save(el)?.disabled).toBe(true);
      expect(text(el.querySelector('[appDialogNote]'))).toContain('Total');
    }

    for (const good of ['12,5', '12.50', '1 234,56', ',5']) {
      typeIn(fixture, amount, good);
      expect(el.textContent).not.toContain('Montant invalide');
      expect(save(el)?.disabled).toBe(false);
    }

    for (const blocking of ['0', '']) {
      typeIn(fixture, amount, blocking);
      expect(el.textContent).not.toContain('Montant invalide');
      expect(save(el)?.disabled).toBe(true);
    }
  });

  it('« Enregistrer » est désactivé tant qu’une dépense n’a pas de type ou de montant, ou qu’un champ obligatoire manque', async () => {
    const { fixture, el } = await ready();
    expect(save(el)?.disabled).toBe(true);
    await pick(
      fixture,
      control(el, 'eventId')[0],
      'Dim. 22 nov. · Stade municipal, Oloron-Sainte-Marie',
    );
    typeIn(fixture, control(el, 'amount')[0], '12,40');
    expect(save(el)?.disabled).toBe(true);
    await pick(fixture, control(el, 'type')[0], 'Essence');
    expect(save(el)?.disabled).toBe(false);

    typeIn(fixture, control(el, 'tripDate')[0], '');
    expect(save(el)?.disabled).toBe(true);
    typeIn(fixture, control(el, 'tripDate')[0], '2026-11-22');
    expect(save(el)?.disabled).toBe(false);

    typeIn(fixture, control(el, 'place')[0], '   ');
    expect(save(el)?.disabled).toBe(true);
  });

  it('lieu vidé : « Le lieu est obligatoire. »', async () => {
    const { fixture, el } = await filled();
    expect(el.textContent).not.toContain('Le lieu est obligatoire.');
    typeIn(fixture, control(el, 'place')[0], '');
    expect(el.textContent).toContain('Le lieu est obligatoire.');
  });

  // Rendering 50 lines of Material fields takes ~0.5 s alone and several
  // times that when the api, club and web suites share the CPU: the default
  // 5 s timeout made this test fail intermittently.
  it('ajoute et retire des dépenses', { timeout: 20_000 }, async () => {
    const { fixture, el } = await ready();
    const add = el.querySelector<HTMLButtonElement>('[data-testid="add-line"]');
    expect(text(add)).toContain('Ajouter une dépense');
    expect(el.querySelector('[aria-label^="Retirer la dépense"]')).toBeNull();

    add?.click();
    await settle(fixture);
    expect(legends(el)[1]).toBe('Dépenses 2');
    expect(selectText(control(el, 'type')[1])).toBe('Choisir…');
    expect(control(el, 'amount')[1]?.value).toBe('');
    el.querySelector<HTMLButtonElement>(
      '[aria-label="Retirer la dépense 2"]',
    )?.click();
    fixture.detectChanges();
    expect(legends(el)[1]).toBe('Dépenses 1');

    // Clicks need no render (the count is a signal): one render for all.
    for (let i = 1; i < 50; i++) add?.click();
    fixture.detectChanges();
    expect(legends(el)[1]).toBe('Dépenses 50');
    expect(el.textContent).not.toContain('/ 50');
    expect(add?.getAttribute('aria-disabled')).toBe('true');
    expect(tooltipOf(fixture, '[data-testid="add-line"]')).toBe(
      LINES_MAX_MESSAGE,
    );
    add?.click();
    fixture.detectChanges();
    expect(control(el, 'amount')).toHaveLength(50);
  });
});

describe('ExpenseReportDialog — tickets', () => {
  it('ajoute et retire un ticket avant l’envoi', async () => {
    const { fixture, el } = await ready();
    const picker = el.querySelector<HTMLInputElement>('input[type=file]');
    expect(picker?.hidden).toBe(true);
    expect(picker?.accept).toContain('application/pdf');
    const click = vi.spyOn(picker as HTMLInputElement, 'click');
    el.querySelector<HTMLButtonElement>('[data-testid="add-ticket"]')?.click();
    expect(click).toHaveBeenCalled();
    expect(text(el.querySelector('[data-testid="add-ticket"] mat-icon'))).toBe(
      'photo_camera',
    );

    await addFile(fixture, el, photo('IMG_2041.jpg'));
    expect(reduceImage).toHaveBeenCalledTimes(1);
    const tile = el.querySelector('[data-testid="ticket"]');
    expect(text(tile)).toContain('IMG_2041.jpg');
    expect(text(tile?.querySelector('mat-icon'))).toBe('image');
    expect(legends(el)[2]).toBe('Tickets 1 / 10');

    el.querySelector<HTMLButtonElement>(
      '[aria-label="Retirer le ticket IMG_2041.jpg"]',
    )?.click();
    fixture.detectChanges();
    expect(el.querySelector('[data-testid="ticket"]')).toBeNull();
    expect(legends(el)[2]).toBe('Tickets 0 / 10');
  });

  it('une photo en cours de réduction bloque l’enregistrement et « Ajouter »', async () => {
    const { fixture, el, http } = await filled();
    let release: (file: File) => void = () => undefined;
    vi.mocked(reduceImage).mockImplementationOnce(
      () => new Promise<File>((resolve) => (release = resolve)),
    );
    const input = el.querySelector<HTMLInputElement>('input[type=file]');
    Object.defineProperty(input, 'files', {
      value: [photo('IMG_1.jpg')],
      configurable: true,
    });
    input?.dispatchEvent(new Event('change'));
    fixture.detectChanges();

    expect(save(el)?.disabled).toBe(true);
    expect(
      el.querySelector<HTMLButtonElement>('[data-testid="add-ticket"]')
        ?.disabled,
    ).toBe(true);
    save(el)?.click();
    http.expectNone('/api/expense-reports');

    release(photo('IMG_1.jpg'));
    await settle(fixture);
    expect(el.querySelector('[data-testid="ticket"]')).not.toBeNull();
    expect(save(el)?.disabled).toBe(false);
    expect(
      el.querySelector<HTMLButtonElement>('[data-testid="add-ticket"]')
        ?.disabled,
    ).toBe(false);
  });

  it('un fichier refusé affiche sa raison sans l’ajouter', async () => {
    const { fixture, el } = await ready();
    await addFile(fixture, el, new File(['x'], 'IMG_1.heic'));
    expect(text(el.querySelector('[data-testid="ticket-error"]'))).toBe(
      'Format refusé. Formats admis : JPEG, PNG, WebP, PDF.',
    );
    expect(el.querySelector('[data-testid="ticket"]')).toBeNull();

    await addFile(
      fixture,
      el,
      new File([new Uint8Array(6_000_000)], 'facture.pdf', {
        type: 'application/pdf',
      }),
    );
    expect(text(el.querySelector('[data-testid="ticket-error"]'))).toBe(
      'Ce fichier dépasse 5 Mo.',
    );
    expect(el.querySelector('[data-testid="ticket"]')).toBeNull();
    expect(reduceImage).not.toHaveBeenCalled();

    await addFile(
      fixture,
      el,
      new File(['%PDF'], 'facture.pdf', { type: 'application/pdf' }),
    );
    expect(el.querySelector('[data-testid="ticket-error"]')).toBeNull();
    expect(text(el.querySelector('[data-testid="ticket"] mat-icon'))).toBe(
      'picture_as_pdf',
    );
    expect(reduceImage).not.toHaveBeenCalled();
  });

  it('dix tickets : « Ajouter » désactivé, raison « 10 tickets au plus »', async () => {
    const { fixture, el } = await ready();
    for (let i = 0; i < 10; i++) {
      await addFile(fixture, el, photo(`IMG_${i}.jpg`));
    }
    expect(legends(el)[2]).toBe('Tickets 10 / 10');
    const add = el.querySelector<HTMLButtonElement>(
      '[data-testid="add-ticket"]',
    );
    expect(add?.getAttribute('aria-disabled')).toBe('true');
    expect(tooltipOf(fixture, '[data-testid="add-ticket"]')).toBe(
      TICKETS_MAX_MESSAGE,
    );
    const picker = el.querySelector<HTMLInputElement>('input[type=file]');
    const click = vi.spyOn(picker as HTMLInputElement, 'click');
    add?.click();
    expect(click).not.toHaveBeenCalled();
  });

  it('stockage plein : « Ajouter » désactivé avec l’icône info et la raison « Stockage des tickets plein : prévenez le bureau. »', async () => {
    const { fixture, el } = await ready({ storageFull: true });
    const add = el.querySelector<HTMLButtonElement>(
      '[data-testid="add-ticket"]',
    );
    expect(add?.getAttribute('aria-disabled')).toBe('true');
    expect(
      Array.from(add?.querySelectorAll('mat-icon') ?? []).map(text),
    ).toContain('info');
    expect(tooltipOf(fixture, '[data-testid="add-ticket"]')).toBe(
      STORAGE_FULL_MESSAGE,
    );
  });
});

describe('ExpenseReportDialog — enregistrement', () => {
  const created = { ...REPORT, id: 'r9', tickets: [], ticketCount: 0 };

  it('enregistre la note puis envoie les tickets un par un', async () => {
    const { fixture, el, http, close, show } = await filled();
    el.querySelector<HTMLButtonElement>('[data-testid="add-line"]')?.click();
    fixture.detectChanges();
    await pick(fixture, control(el, 'type')[1], 'Autre…');
    typeIn(fixture, control(el, 'otherLabel')[0], ' Parking ');
    typeIn(fixture, control(el, 'amount')[1], '38,50');
    typeIn(fixture, control(el, 'comment')[1], 'Centre');
    await addFile(fixture, el, photo('IMG_1.jpg'));
    await addFile(fixture, el, photo('IMG_2.jpg'));

    save(el)?.click();
    fixture.detectChanges();
    expect(save(el)?.disabled).toBe(true);
    expect(save(el)?.getAttribute('aria-busy')).toBe('true');
    const post = http.expectOne('/api/expense-reports');
    expect(post.request.method).toBe('POST');
    expect(post.request.body).toEqual({
      teamId: 't1',
      place: 'Stade municipal, Oloron-Sainte-Marie',
      purpose: null,
      tripDate: '2026-11-22',
      eventId: 'm1',
      payeeUserId: 'me',
      payeeName: null,
      lines: [
        { type: 'fuel', otherLabel: null, amountCents: 1240, comment: null },
        {
          type: 'other',
          otherLabel: 'Parking',
          amountCents: 3850,
          comment: 'Centre',
        },
      ],
    });
    post.flush({ report: created });

    const first = http.expectOne('/api/expense-reports/r9/tickets');
    expect((first.request.body as FormData).get('file')).toHaveProperty(
      'name',
      'IMG_1.jpg',
    );
    first.flush({ ticket: TICKET('k1', 'IMG_1.jpg') });
    const second = http.expectOne('/api/expense-reports/r9/tickets');
    expect((second.request.body as FormData).get('file')).toHaveProperty(
      'name',
      'IMG_2.jpg',
    );
    expect(close).not.toHaveBeenCalled();
    second.flush({ ticket: TICKET('k2', 'IMG_2.jpg') });

    expect(show).toHaveBeenCalledWith(
      expect.objectContaining({
        kind: 'success',
        message: 'Note de frais enregistrée.',
      }),
    );
    expect(close).toHaveBeenCalledWith(true);
  });

  it('un ticket en échec laisse le dialogue ouvert sur la note créée', async () => {
    const { fixture, el, http, close } = await filled();
    await addFile(fixture, el, photo('IMG_1.jpg'));
    await addFile(fixture, el, photo('IMG_2.jpg'));

    save(el)?.click();
    http.expectOne('/api/expense-reports').flush({ report: created });
    http
      .expectOne('/api/expense-reports/r9/tickets')
      .flush({ ticket: TICKET('k1', 'IMG_1.jpg') });
    http
      .expectOne('/api/expense-reports/r9/tickets')
      .flush(
        { error: { code: 'STORAGE_FULL', message: 'plein' } },
        { status: 409, statusText: 'Conflict' },
      );
    fixture.detectChanges();

    expect(close).not.toHaveBeenCalled();
    expect(
      text(el.querySelector('[role="alert"][data-testid="server-banner"]')),
    ).toContain(STORAGE_FULL_MESSAGE);
    expect(legends(el)[2]).toBe('Tickets 2 / 10');
    expect(save(el)?.disabled).toBe(false);

    save(el)?.click();
    const put = http.expectOne('/api/expense-reports/r9');
    expect(put.request.method).toBe('PUT');
    http.expectNone(
      (r) => r.method === 'POST' && r.url === '/api/expense-reports',
    );
    put.flush({ report: { ...created, tickets: [TICKET('k1', 'IMG_1.jpg')] } });
    const resent = http.expectOne('/api/expense-reports/r9/tickets');
    expect((resent.request.body as FormData).get('file')).toHaveProperty(
      'name',
      'IMG_2.jpg',
    );
    resent.flush(
      { error: { code: 'STORAGE_FULL', message: 'plein' } },
      { status: 409, statusText: 'Conflict' },
    );
    fixture.detectChanges();

    exit(el)?.click();
    expect(close).toHaveBeenCalledWith(true);
  });

  it('modification : titre « Modifier la note », champs préremplis (montants en « 12,40 », dépense « Autre… » avec son type saisi), tickets existants', async () => {
    const { fixture, el, http, close } = await ready({ report: REPORT });
    expect(text(el.querySelector('h2'))).toBe('Modifier la note');
    expect(selectText(control(el, 'teamId')[0])).toBe('U15');
    expect(selectText(control(el, 'eventId')[0])).toBe(
      'Dim. 22 nov. · Stade municipal, Oloron-Sainte-Marie',
    );
    expect(control(el, 'place')[0]?.value).toBe(REPORT.place);
    expect(control(el, 'tripDate')[0]?.value).toBe('2026-11-22');
    expect(selectText(control(el, 'payee')[0])).toBe('Marc Darrigrand');
    expect(control(el, 'type').map(selectText)).toEqual(['Essence', 'Autre…']);
    expect(control(el, 'amount').map((i) => i.value)).toEqual([
      '12,40',
      '5,00',
    ]);
    expect(control(el, 'otherLabel')[0]?.value).toBe('Parking');
    expect(control(el, 'comment').map((i) => i.value)).toEqual(['', 'Gare']);
    expect(
      Array.from(el.querySelectorAll('[data-testid="ticket-name"]')).map(text),
    ).toEqual(['IMG_2041.jpg', 'peage.pdf']);
    expect(legends(el)[2]).toBe('Tickets 2 / 10');

    el.querySelector<HTMLButtonElement>(
      '[aria-label="Retirer le ticket IMG_2041.jpg"]',
    )?.click();
    fixture.detectChanges();
    expect(legends(el)[2]).toBe('Tickets 1 / 10');
    save(el)?.click();
    const put = http.expectOne('/api/expense-reports/r1');
    expect(put.request.method).toBe('PUT');
    expect(put.request.body).toMatchObject({
      payeeUserId: 'darrigrand',
      payeeName: null,
      eventId: 'm1',
    });
    put.flush({ report: REPORT });
    const remove = http.expectOne('/api/expense-reports/r1/tickets/k1');
    expect(remove.request.method).toBe('DELETE');
    remove.flush(null, { status: 204, statusText: 'No Content' });
    expect(close).toHaveBeenCalledWith(true);
  });

  it('un ticket déjà supprimé ailleurs ne bloque pas les envois suivants', async () => {
    const { fixture, el, http, close } = await ready({ report: REPORT });
    el.querySelector<HTMLButtonElement>(
      '[aria-label="Retirer le ticket IMG_2041.jpg"]',
    )?.click();
    fixture.detectChanges();
    await addFile(fixture, el, photo('IMG_9.jpg'));
    save(el)?.click();
    http.expectOne('/api/expense-reports/r1').flush({ report: REPORT });
    http.expectOne('/api/expense-reports/r1/tickets/k1').flush(
      {
        error: {
          code: 'EXPENSE_TICKET_NOT_FOUND',
          message: 'Ticket introuvable.',
        },
      },
      { status: 404, statusText: 'Not Found' },
    );
    await settle(fixture);
    http
      .expectOne('/api/expense-reports/r1/tickets')
      .flush({ ticket: TICKET('k9', 'IMG_9.jpg') });
    await settle(fixture);
    expect(close).toHaveBeenCalledWith(true);
  });

  it('modification : une personne qui n’est plus proposée s’ouvre en « Autre personne… » avec son nom', async () => {
    for (const payeeUserId of [null, 'parti']) {
      const { el, http } = await ready({
        report: { ...REPORT, payeeUserId, payeeName: 'Julie Lassalle' },
      });
      expect(selectText(control(el, 'payee')[0])).toBe('Autre personne…');
      expect(
        el.querySelector<HTMLInputElement>(
          '[aria-label="Nom de la personne à rembourser"]',
        )?.value,
      ).toBe('Julie Lassalle');
      save(el)?.click();
      const put = http.expectOne('/api/expense-reports/r1');
      expect(put.request.body).toMatchObject({
        payeeUserId: null,
        payeeName: 'Julie Lassalle',
      });
      put.flush({ report: REPORT });
    }
  });

  it('un match supprimé laisse « Aucun match »', async () => {
    const { el, http } = await ready({ report: { ...REPORT, match: null } });
    expect(selectText(control(el, 'eventId')[0])).toBe('Aucun match');
    expect(control(el, 'place')[0]?.value).toBe(REPORT.place);
    save(el)?.click();
    const put = http.expectOne('/api/expense-reports/r1');
    expect(put.request.body).toMatchObject({ eventId: null });
    put.flush({ report: REPORT });
  });

  it('échec du POST : bandeau d’erreur, rien n’est fermé', async () => {
    const { fixture, el, http, close } = await filled();
    await addFile(fixture, el, photo('IMG_1.jpg'));
    save(el)?.click();
    http
      .expectOne('/api/expense-reports')
      .flush(
        { error: { code: 'VALIDATION_ERROR', message: 'invalide' } },
        { status: 400, statusText: 'Bad Request' },
      );
    fixture.detectChanges();
    expect(text(el.querySelector('[data-testid="server-banner"]'))).toContain(
      'Note invalide : vérifiez les champs.',
    );
    expect(close).not.toHaveBeenCalled();
    expect(save(el)?.disabled).toBe(false);

    exit(el)?.click();
    expect(close).toHaveBeenCalledWith(false);

    save(el)?.click();
    const retry = http.expectOne('/api/expense-reports');
    expect(retry.request.method).toBe('POST');
    retry.flush(
      { error: { code: 'VALIDATION_ERROR', message: 'invalide' } },
      { status: 400, statusText: 'Bad Request' },
    );
  });
});

describe('ExpenseReportDialog — rattachement au Club', () => {
  const CLUB_OPTIONS: ExpenseFormOptionsResponse = {
    matches: [],
    payees: [OPTIONS.payees[0], OPTIONS.payees[2]],
  };
  const CLUB_REPORT: ExpenseReportDetailDto = {
    ...REPORT,
    teamId: null,
    teamName: null,
    place: null,
    purpose: 'Formation arbitre N1',
    match: null,
    createdById: 'me',
    payeeUserId: 'me',
    payeeName: 'Laurent Etcheverry',
  };

  const overlay = () => TestBed.inject(OverlayContainer).getContainerElement();

  const fieldOf = (el: HTMLElement, name: string) =>
    control(el, name)[0]?.closest('mat-form-field') ?? null;

  const labelOf = (el: HTMLElement, name: string) =>
    text(fieldOf(el, name)?.querySelector('mat-label'));

  const requiredMarker = (el: HTMLElement, name: string) =>
    fieldOf(el, name)?.querySelector('.mat-mdc-form-field-required-marker') ??
    null;

  /** Team options as listed, with the separator spelled `—`. */
  async function teamEntries(
    fixture: ComponentFixture<unknown>,
    el: HTMLElement,
  ): Promise<string[]> {
    await openSelect(fixture, control(el, 'teamId')[0]);
    const panel = overlay().querySelector('.mat-mdc-select-panel');
    return Array.from(panel?.children ?? []).map((c) =>
      c.tagName.toLowerCase() === 'mat-divider' ? '—' : text(c),
    );
  }

  /** Coach on a single team who switches to the Club. */
  async function club() {
    const ctx = await ready();
    await pick(ctx.fixture, control(ctx.el, 'teamId')[0], 'Club (hors équipe)');
    ctx.http.expectOne(CLUB_OPTIONS_URL).flush(CLUB_OPTIONS);
    await settle(ctx.fixture);
    return ctx;
  }

  it('le champ Équipe liste les équipes puis, après un séparateur, « Club (hors équipe) »', async () => {
    const bureau = await setup({ scope: 'bureau', teams: TEAMS });
    expect(await teamEntries(bureau.fixture, bureau.el)).toEqual([
      'U15',
      'U12',
      '—',
      'Club (hors équipe)',
    ]);

    const creation = await ready();
    expect(await teamEntries(creation.fixture, creation.el)).toEqual([
      'U15',
      '—',
      'Club (hors équipe)',
    ]);

    const own = await ready({ report: { ...REPORT, createdById: 'me' } });
    expect(await teamEntries(own.fixture, own.el)).toEqual([
      'U15',
      '—',
      'Club (hors équipe)',
    ]);
  });

  it('absent pour un coach sur une note déposée par quelqu’un d’autre', async () => {
    const { fixture, el } = await ready({ report: REPORT });
    expect(await teamEntries(fixture, el)).toEqual(['U15']);
  });

  it('choisir le Club masque le match, affiche « Motif », rend le lieu facultatif et renomme la date et le bloc', async () => {
    const { fixture, el } = await club();
    expect(control(el, 'eventId')).toEqual([]);
    expect(legends(el)[0]).toBe('Informations');
    expect(labelOf(el, 'tripDate')).toBe('Date');

    const purpose = control(el, 'purpose')[0];
    expect(labelOf(el, 'purpose')).toBe('Motif');
    expect(requiredMarker(el, 'purpose')).not.toBeNull();
    expect(purpose?.getAttribute('maxlength')).toBe('200');
    expect(purpose?.placeholder).toBe('Formation arbitre N1, AG de ligue…');
    // The purpose takes the place of the match: right after the team.
    const fields = Array.from(el.querySelectorAll('fieldset')[0].children);
    expect(fields.indexOf(fieldOf(el, 'purpose') as Element)).toBe(
      fields.indexOf(fieldOf(el, 'teamId') as Element) + 1,
    );

    expect(labelOf(el, 'place')).toBe('Lieu');
    expect(requiredMarker(el, 'place')).toBeNull();
    typeIn(fixture, control(el, 'place')[0], '');
    expect(el.textContent).not.toContain('Le lieu est obligatoire.');
  });

  it('motif vidé ou fait d’espaces : « Le motif est obligatoire. » et « Enregistrer » désactivé', async () => {
    const { fixture, el } = await club();
    typeIn(fixture, control(el, 'tripDate')[0], '2026-12-05');
    await pick(fixture, control(el, 'type')[0], 'Autre…');
    typeIn(fixture, control(el, 'otherLabel')[0], 'Inscription');
    typeIn(fixture, control(el, 'amount')[0], '85');
    expect(save(el)?.disabled).toBe(true);

    typeIn(fixture, control(el, 'purpose')[0], 'Formation arbitre N1');
    expect(save(el)?.disabled).toBe(false);

    typeIn(fixture, control(el, 'purpose')[0], '');
    expect(el.textContent).toContain('Le motif est obligatoire.');
    expect(save(el)?.disabled).toBe(true);

    typeIn(fixture, control(el, 'purpose')[0], '   ');
    expect(save(el)?.disabled).toBe(true);
  });

  it('équipe → Club → équipe : motif vidé, match réaffiché, lieu obligatoire, coach remis comme personne à rembourser', async () => {
    const { fixture, el, http } = await setup({ teams: TEAMS });
    await pick(fixture, control(el, 'teamId')[0], 'U15');
    http.expectOne(OPTIONS_URL('t1')).flush(OPTIONS);
    await settle(fixture);
    await pick(
      fixture,
      control(el, 'eventId')[0],
      'Dim. 22 nov. · Stade municipal, Oloron-Sainte-Marie',
    );

    await pick(fixture, control(el, 'teamId')[0], 'Club (hors équipe)');
    http.expectOne(CLUB_OPTIONS_URL).flush(CLUB_OPTIONS);
    await settle(fixture);
    typeIn(fixture, control(el, 'purpose')[0], 'Formation arbitre N1');
    typeIn(fixture, control(el, 'place')[0], '');
    await pick(fixture, control(el, 'payee')[0], 'Pierre Haurie');

    await pick(fixture, control(el, 'teamId')[0], 'U12');
    http.expectOne(OPTIONS_URL('t2')).flush(OPTIONS);
    await settle(fixture);
    expect(control(el, 'purpose')).toEqual([]);
    expect(selectText(control(el, 'eventId')[0])).toBe('Aucun match');
    expect(legends(el)[0]).toBe('Déplacement');
    expect(labelOf(el, 'tripDate')).toBe('Date du déplacement');
    expect(requiredMarker(el, 'place')).not.toBeNull();
    typeIn(fixture, control(el, 'place')[0], '');
    expect(el.textContent).toContain('Le lieu est obligatoire.');
    expect(selectText(control(el, 'payee')[0])).toBe(
      'Laurent Etcheverry (vous)',
    );

    await pick(fixture, control(el, 'teamId')[0], 'Club (hors équipe)');
    http.expectOne(CLUB_OPTIONS_URL).flush(CLUB_OPTIONS);
    await settle(fixture);
    expect(control(el, 'purpose')[0]?.value).toBe('');
  });

  it('passer d’une équipe au Club retire le match relié', async () => {
    const { fixture, el, http } = await filled();
    await pick(fixture, control(el, 'teamId')[0], 'Club (hors équipe)');
    http.expectOne(CLUB_OPTIONS_URL).flush(CLUB_OPTIONS);
    await settle(fixture);
    typeIn(fixture, control(el, 'purpose')[0], 'Formation arbitre N1');
    save(el)?.click();
    const post = http.expectOne('/api/expense-reports');
    expect(post.request.body).toMatchObject({
      teamId: null,
      eventId: null,
      purpose: 'Formation arbitre N1',
      place: 'Stade municipal, Oloron-Sainte-Marie',
    });
    post.flush({ report: CLUB_REPORT });
  });

  it('coach sans équipe : le Club est présélectionné et ses options chargées', async () => {
    const { fixture, el, http } = await setup({ teams: [] });
    http.expectOne(CLUB_OPTIONS_URL).flush(CLUB_OPTIONS);
    await settle(fixture);
    expect(selectText(control(el, 'teamId')[0])).toBe('Club (hors équipe)');
    expect(control(el, 'purpose')).toHaveLength(1);
    expect(await teamEntries(fixture, el)).toEqual(['Club (hors équipe)']);
  });

  it('enregistre une note Club : sans équipe ni match, lieu null tant qu’il n’est pas saisi', async () => {
    for (const [typed, place] of [
      ['', null],
      [' CREPS de Talence ', 'CREPS de Talence'],
    ] as const) {
      const { fixture, el, http } = await setup({ teams: [] });
      http.expectOne(CLUB_OPTIONS_URL).flush(CLUB_OPTIONS);
      await settle(fixture);
      typeIn(fixture, control(el, 'purpose')[0], ' Formation arbitre N1 ');
      typeIn(fixture, control(el, 'place')[0], typed);
      typeIn(fixture, control(el, 'tripDate')[0], '2026-12-05');
      await pick(fixture, control(el, 'type')[0], 'Autre…');
      typeIn(fixture, control(el, 'otherLabel')[0], 'Inscription');
      typeIn(fixture, control(el, 'amount')[0], '85');
      save(el)?.click();
      const post = http.expectOne('/api/expense-reports');
      expect(post.request.method).toBe('POST');
      expect(post.request.body).toEqual({
        teamId: null,
        purpose: 'Formation arbitre N1',
        place,
        tripDate: '2026-12-05',
        eventId: null,
        payeeUserId: 'me',
        payeeName: null,
        lines: [
          {
            type: 'other',
            otherLabel: 'Inscription',
            amountCents: 8500,
            comment: null,
          },
        ],
      });
      post.flush({ report: CLUB_REPORT });
    }
  });

  it('modification d’une note Club : Club sélectionné, motif prérempli', async () => {
    const { fixture, el, http } = await setup({ report: CLUB_REPORT });
    http.expectOne(CLUB_OPTIONS_URL).flush(CLUB_OPTIONS);
    await settle(fixture);
    expect(selectText(control(el, 'teamId')[0])).toBe('Club (hors équipe)');
    expect(control(el, 'purpose')[0]?.value).toBe('Formation arbitre N1');
    expect(control(el, 'place')[0]?.value).toBe('');
    expect(save(el)?.disabled).toBe(false);
    save(el)?.click();
    const put = http.expectOne('/api/expense-reports/r1');
    expect(put.request.body).toMatchObject({
      teamId: null,
      purpose: 'Formation arbitre N1',
      place: null,
    });
    put.flush({ report: CLUB_REPORT });
  });

  it('refus TEAM_FORBIDDEN d’une note Club : « Seul le déposant peut rattacher cette note au Club. »', async () => {
    const { fixture, el, http } = await setup({ report: CLUB_REPORT });
    http.expectOne(CLUB_OPTIONS_URL).flush(CLUB_OPTIONS);
    await settle(fixture);
    save(el)?.click();
    http
      .expectOne('/api/expense-reports/r1')
      .flush(
        { error: { code: 'TEAM_FORBIDDEN', message: 'interdit' } },
        { status: 403, statusText: 'Forbidden' },
      );
    fixture.detectChanges();
    expect(text(el.querySelector('[data-testid="server-banner"]'))).toBe(
      'Seul le déposant peut rattacher cette note au Club.',
    );
  });

  it('refus TEAM_FORBIDDEN d’une note d’équipe : message inchangé', async () => {
    const { fixture, el, http } = await filled();
    save(el)?.click();
    http
      .expectOne('/api/expense-reports')
      .flush(
        { error: { code: 'TEAM_FORBIDDEN', message: 'interdit' } },
        { status: 403, statusText: 'Forbidden' },
      );
    fixture.detectChanges();
    expect(text(el.querySelector('[data-testid="server-banner"]'))).toBe(
      'Vous ne coachez pas cette équipe.',
    );
  });
});

describe('openExpenseReportDialog', () => {
  it('ouvre le cadre plein écran sur téléphone et rend true seulement si une note a été enregistrée, l’avertissement sur les originaux décrit le dialogue', () => {
    const data: ExpenseReportDialogData = {
      scope: 'coach',
      teams: TEAMS,
      report: null,
      storageFull: false,
    };
    for (const [closedWith, expected] of [
      [true, true],
      [false, false],
      [undefined, false],
    ] as const) {
      const open = vi.fn(() => ({ afterClosed: () => of(closedWith) }));
      let got: boolean | undefined;
      openExpenseReportDialog(
        { open } as unknown as MatDialog,
        true,
        data,
      ).subscribe((saved) => (got = saved));
      expect(got).toBe(expected);
      expect(open).toHaveBeenCalledWith(
        ExpenseReportDialog,
        expect.objectContaining({
          width: '100vw',
          height: '100dvh',
          data,
          disableClose: true,
          autoFocus: 'first-tabbable',
          ariaDescribedBy: 'expense-originals-warning',
        }),
      );
    }
  });
});
