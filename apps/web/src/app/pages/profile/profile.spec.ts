import { BreakpointObserver } from '@angular/cdk/layout';
import { TestBed } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { MatSnackBar } from '@angular/material/snack-bar';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { Router, provideRouter } from '@angular/router';
import { AUTH_ERROR_CODES, type ProfileDto } from '@pumas/shared-contracts';
import { BehaviorSubject, NEVER, Subject, map, of, throwError } from 'rxjs';
import { vi } from 'vitest';
import { AuthService } from '../../core/auth/auth.service';
import { ProfileService } from '../../core/profile/profile.service';
import { Profile } from './profile';

const ADULT: ProfileDto = {
  id: 'u1',
  email: 'julien@pumas.fr',
  firstName: 'Julien',
  lastName: 'Aguirre',
  birthDate: '1998-03-14',
  age: 28,
  minor: false,
  roles: ['joueur', 'coach'],
  licenceNumber: 123456,
  category: { id: 'c1', name: 'Seniors' },
  teams: [
    { id: 't1', name: 'Pumas 1' },
    { id: 't2', name: 'Pumas Softball' },
  ],
  diplomas: [
    {
      code: 'UC_REGLE',
      obtainedAt: '2023-09-03',
      validity: 'invalid',
      expiresAt: '2025-09-03',
    },
  ],
  guardians: [],
};

const MINOR: ProfileDto = {
  ...ADULT,
  birthDate: '2011-05-02',
  age: 15,
  minor: true,
  roles: [],
  licenceNumber: null,
  category: null,
  teams: [],
  diplomas: [],
  guardians: [
    {
      firstName: 'Marie',
      lastName: 'Aguirre',
      phone: '06 12 34 56 78',
      email: null,
    },
  ],
};

function httpError(code: string, status = 400): unknown {
  return { status, error: { error: { code, message: 'x' } } };
}

/** The page sends a signed-out user to the login, coming back to /profil. */
function expectSentToLogin(navigate: ReturnType<typeof vi.fn>): void {
  expect(navigate).toHaveBeenCalledTimes(1);
  expect(String(navigate.mock.calls[0][0])).toBe('/login?retour=%2Fprofil');
}

/** Fake `BreakpointObserver`: compact layout (< 960 px) or not, switchable. */
function breakpoints(compact: boolean) {
  const matches$ = new BehaviorSubject(compact);
  return {
    observe: () =>
      matches$.pipe(map((matches) => ({ matches, breakpoints: {} }))),
    setCompact: (value: boolean) => matches$.next(value),
  };
}

function setup(profile: ProfileDto = ADULT, { compact = false } = {}) {
  const profileService = {
    get: vi.fn().mockReturnValue(of(profile)),
    update: vi.fn().mockReturnValue(of(profile)),
  };
  const auth = {
    refresh: vi.fn().mockReturnValue(of({ id: profile.id })),
    clearLocalSession: vi.fn(),
  };
  const snackBar = { open: vi.fn() };
  const dialog = {
    open: vi.fn().mockReturnValue({ afterClosed: () => of(true) }),
  };
  const layout = breakpoints(compact);

  TestBed.configureTestingModule({
    imports: [Profile],
    providers: [
      provideRouter([]),
      provideNoopAnimations(),
      { provide: ProfileService, useValue: profileService },
      { provide: AuthService, useValue: auth },
      { provide: MatSnackBar, useValue: snackBar },
      { provide: MatDialog, useValue: dialog },
      { provide: BreakpointObserver, useValue: layout },
    ],
  });

  const navigate = vi
    .spyOn(TestBed.inject(Router), 'navigateByUrl')
    .mockResolvedValue(true);
  const fixture = TestBed.createComponent(Profile);
  fixture.detectChanges();
  const compiled = fixture.nativeElement as HTMLElement;
  return {
    fixture,
    compiled,
    profileService,
    auth,
    snackBar,
    dialog,
    layout,
    navigate,
  };
}

function setInput(root: ParentNode, selector: string, value: string): void {
  const input = root.querySelector(selector) as HTMLInputElement;
  input.value = value;
  input.dispatchEvent(new Event('input'));
}

function byTestId(root: ParentNode, id: string): HTMLElement | null {
  return root.querySelector(`[data-testid="${id}"]`);
}

function allByTestId(root: ParentNode, id: string): HTMLElement[] {
  return Array.from(root.querySelectorAll(`[data-testid="${id}"]`));
}

function saveButton(compiled: HTMLElement): HTMLButtonElement {
  return byTestId(compiled, 'save') as HTMLButtonElement;
}

function saveStatus(compiled: HTMLElement): string | undefined {
  return byTestId(compiled, 'save-status')?.textContent?.trim();
}

/** Text of the `mat-error` under the field bound to `name`, if any. */
function fieldError(root: ParentNode, name: string): string | undefined {
  return root
    .querySelector(`[formControlName="${name}"]`)
    ?.closest('mat-form-field')
    ?.querySelector('mat-error')
    ?.textContent?.trim();
}

describe('Profile (page /profil)', () => {
  describe('chargement', () => {
    it('annonce le chargement en cours', () => {
      TestBed.configureTestingModule({
        imports: [Profile],
        providers: [
          provideRouter([]),
          provideNoopAnimations(),
          {
            provide: ProfileService,
            useValue: { get: () => NEVER, update: vi.fn() },
          },
          { provide: AuthService, useValue: { refresh: vi.fn() } },
          { provide: BreakpointObserver, useValue: breakpoints(false) },
        ],
      });
      const fixture = TestBed.createComponent(Profile);
      fixture.detectChanges();
      const status = (fixture.nativeElement as HTMLElement).querySelector(
        '[role="status"]',
      );

      expect(status?.getAttribute('aria-busy')).toBe('true');
      expect(status?.textContent).toContain('Chargement du profil…');
    });

    it('propose « Réessayer » si le profil ne se charge pas', () => {
      const profileService = {
        get: vi
          .fn()
          .mockReturnValueOnce(throwError(() => new Error('boom')))
          .mockReturnValue(of(ADULT)),
        update: vi.fn(),
      };
      TestBed.configureTestingModule({
        imports: [Profile],
        providers: [
          provideRouter([]),
          provideNoopAnimations(),
          { provide: ProfileService, useValue: profileService },
          { provide: AuthService, useValue: { refresh: vi.fn() } },
          { provide: BreakpointObserver, useValue: breakpoints(false) },
        ],
      });
      const fixture = TestBed.createComponent(Profile);
      fixture.detectChanges();
      const compiled = fixture.nativeElement as HTMLElement;

      expect(byTestId(compiled, 'load-error')?.textContent).toContain(
        'Impossible de charger votre profil',
      );
      (byTestId(compiled, 'retry') as HTMLButtonElement).click();
      fixture.detectChanges();

      expect(profileService.get).toHaveBeenCalledTimes(2);
      expect(byTestId(compiled, 'load-error')).toBeNull();
      expect(
        (
          compiled.querySelector(
            '[formControlName="email"]',
          ) as HTMLInputElement
        ).value,
      ).toBe('julien@pumas.fr');
    });
  });

  describe('session expirée', () => {
    it('renvoie vers la connexion si le chargement répond 401', () => {
      const { compiled, profileService, auth, navigate, fixture } = setup();
      profileService.get.mockReturnValue(
        throwError(() => httpError('UNAUTHENTICATED', 401)),
      );
      (fixture.componentInstance as unknown as { load(): void }).load();
      fixture.detectChanges();

      expect(auth.clearLocalSession).toHaveBeenCalledTimes(1);
      expectSentToLogin(navigate);
      expect(byTestId(compiled, 'load-error')).toBeNull();
    });

    it("renvoie vers la connexion si l'enregistrement répond 401", () => {
      const { fixture, compiled, profileService, auth, navigate } = setup();
      profileService.update.mockReturnValue(
        throwError(() => httpError('UNAUTHENTICATED', 401)),
      );
      setInput(compiled, '[formControlName="firstName"]', 'Jules');
      fixture.detectChanges();
      saveButton(compiled).click();
      fixture.detectChanges();

      expect(auth.clearLocalSession).toHaveBeenCalledTimes(1);
      expectSentToLogin(navigate);
      expect(byTestId(compiled, 'save-error')).toBeNull();
    });

    it('renvoie vers la connexion quand le bloc mot de passe perd la session', () => {
      const { fixture, auth, navigate } = setup();
      const block = fixture.debugElement.query(
        (el) => el.name === 'app-password-change',
      );
      (
        block.componentInstance as { sessionLost: { emit(): void } }
      ).sessionLost.emit();

      // The block already cleared the session itself before emitting.
      expect(auth.clearLocalSession).not.toHaveBeenCalled();
      expectSentToLogin(navigate);
    });

    it('ne redirige plus une fois la page quittée', () => {
      const { fixture, compiled, auth, navigate } = setup();
      const late = new Subject<null>();
      auth.refresh.mockReturnValue(late);
      setInput(compiled, '[formControlName="firstName"]', 'Jules');
      fixture.detectChanges();
      saveButton(compiled).click();
      expect(auth.refresh).toHaveBeenCalledTimes(1);
      fixture.destroy();

      late.next(null);

      expect(navigate).not.toHaveBeenCalled();
    });

    it('efface la session sans naviguer sur un 401 reçu après le départ', () => {
      const { fixture, compiled, profileService, auth, navigate } = setup();
      const late = new Subject<never>();
      profileService.update.mockReturnValue(late);
      setInput(compiled, '[formControlName="firstName"]', 'Jules');
      fixture.detectChanges();
      saveButton(compiled).click();
      expect(profileService.update).toHaveBeenCalledTimes(1);
      fixture.destroy();

      late.error(httpError('UNAUTHENTICATED', 401));

      expect(auth.clearLocalSession).toHaveBeenCalledTimes(1);
      expect(navigate).not.toHaveBeenCalled();
    });

    // `refresh()` (mocked here) already cleared the local session on its 401.
    it('renvoie vers la connexion si la session disparaît après un enregistrement', () => {
      const { fixture, compiled, auth, navigate } = setup();
      auth.refresh.mockReturnValue(of(null));
      setInput(compiled, '[formControlName="firstName"]', 'Jules');
      fixture.detectChanges();
      saveButton(compiled).click();
      fixture.detectChanges();

      expectSentToLogin(navigate);
    });
  });

  describe('identité', () => {
    it("pré-remplit le formulaire et affiche l'âge enregistré", () => {
      const { compiled } = setup();

      expect(
        (
          compiled.querySelector(
            '[formControlName="firstName"]',
          ) as HTMLInputElement
        ).value,
      ).toBe('Julien');
      expect(
        (
          compiled.querySelector(
            '[formControlName="birthDate"]',
          ) as HTMLInputElement
        ).value,
      ).toBe('1998-03-14');
      expect(byTestId(compiled, 'age')?.textContent).toContain('28 ans');
      expect(byTestId(compiled, 'minor-badge')).toBeNull();
    });

    it('marque les champs prénom et nom comme obligatoires', () => {
      const { compiled } = setup();

      for (const name of ['firstName', 'lastName']) {
        const input = compiled.querySelector(
          `[formControlName="${name}"]`,
        ) as HTMLInputElement;
        expect(input.required).toBe(true);
      }
    });

    it('affiche la mention « Mineur » pour un compte mineur', () => {
      const { compiled } = setup(MINOR);

      expect(byTestId(compiled, 'age')?.textContent).toContain('15 ans');
      expect(byTestId(compiled, 'minor-badge')?.textContent).toContain(
        'Mineur',
      );
    });
  });

  describe('mise en page', () => {
    it('titre les sections du formulaire et affiche les informations du club', () => {
      const { compiled } = setup(MINOR);

      expect(
        Array.from(compiled.querySelectorAll('.profile__form h2')).map((h) =>
          h.textContent?.trim(),
        ),
      ).toEqual(['Identité', 'Connexion', 'Contacts parents']);
      expect(byTestId(compiled, 'club-info')).not.toBeNull();
      expect(byTestId(compiled, 'password-change')).not.toBeNull();
    });
  });

  describe('passage majeur → mineur', () => {
    // Ten years old whatever the day the suite runs.
    const minorBirthDate = `${new Date().getFullYear() - 10}-06-01`;

    function makeMinor(compiled: HTMLElement) {
      setInput(compiled, '[formControlName="birthDate"]', minorBirthDate);
    }

    it('demande confirmation avant d’enregistrer', () => {
      const { fixture, compiled, dialog, profileService } = setup();
      makeMinor(compiled);
      fixture.detectChanges();
      saveButton(compiled).click();

      expect(dialog.open).toHaveBeenCalledTimes(1);
      const { data } = dialog.open.mock.calls[0][1] as {
        data: { title: string; paragraphs: string[] };
      };
      expect(data.title).toBe('Passer votre compte en mineur ?');
      expect(data.paragraphs[0]).toContain(
        `01/06/${new Date().getFullYear() - 10}`,
      );
      expect(profileService.update).toHaveBeenCalledWith(
        expect.objectContaining({ birthDate: minorBirthDate }),
      );
    });

    it('n’enregistre rien si la confirmation est refusée', () => {
      const { fixture, compiled, dialog, profileService } = setup();
      dialog.open.mockReturnValue({ afterClosed: () => of(false) });
      makeMinor(compiled);
      fixture.detectChanges();
      saveButton(compiled).click();
      fixture.detectChanges();

      expect(profileService.update).not.toHaveBeenCalled();
      expect(
        (
          compiled.querySelector(
            '[formControlName="birthDate"]',
          ) as HTMLInputElement
        ).value,
      ).toBe(minorBirthDate);
      expect(saveButton(compiled).disabled).toBe(false);
    });

    it('traite Échap ou un clic à côté comme une annulation', () => {
      const { fixture, compiled, dialog, profileService } = setup();
      dialog.open.mockReturnValue({ afterClosed: () => of(undefined) });
      makeMinor(compiled);
      fixture.detectChanges();
      saveButton(compiled).click();
      fixture.detectChanges();

      expect(profileService.update).not.toHaveBeenCalled();
      expect(saveButton(compiled).disabled).toBe(false);
    });

    it('n’ouvre qu’une confirmation sur un double clic', () => {
      const { fixture, compiled, dialog } = setup();
      dialog.open.mockReturnValue({ afterClosed: () => NEVER });
      makeMinor(compiled);
      fixture.detectChanges();
      saveButton(compiled).click();
      saveButton(compiled).click();

      expect(dialog.open).toHaveBeenCalledTimes(1);
    });

    it('ne demande rien si le compte reste majeur', () => {
      const { fixture, compiled, dialog, profileService } = setup();
      setInput(compiled, '[formControlName="birthDate"]', '1999-01-01');
      fixture.detectChanges();
      saveButton(compiled).click();

      expect(dialog.open).not.toHaveBeenCalled();
      expect(profileService.update).toHaveBeenCalledTimes(1);
    });

    it('ne demande rien pour un compte déjà mineur', () => {
      const { fixture, compiled, dialog, profileService } = setup(MINOR);
      makeMinor(compiled);
      fixture.detectChanges();
      saveButton(compiled).click();

      expect(dialog.open).not.toHaveBeenCalled();
      expect(profileService.update).toHaveBeenCalledTimes(1);
    });
  });

  describe('changement d’email', () => {
    it('ne demande le mot de passe actuel que si l’email change réellement', () => {
      const { fixture, compiled } = setup();
      const passwordField = () =>
        compiled.querySelector(
          '.profile__form [formControlName="currentPassword"]',
        );

      expect(passwordField()).toBeNull();

      setInput(compiled, '[formControlName="email"]', '  JULIEN@Pumas.fr ');
      fixture.detectChanges();
      expect(passwordField()).toBeNull();

      setInput(compiled, '[formControlName="email"]', 'julien@club.fr');
      fixture.detectChanges();
      expect(passwordField()).not.toBeNull();
      expect(saveButton(compiled).disabled).toBe(true);

      setInput(compiled, '[formControlName="currentPassword"]', 'secret123');
      fixture.detectChanges();
      expect(saveButton(compiled).disabled).toBe(false);
    });
  });

  describe('contacts parents', () => {
    it('masque la section pour un compte majeur', () => {
      const { compiled } = setup();

      expect(byTestId(compiled, 'guardians')).toBeNull();
    });

    it('marque le prénom et le nom du contact comme obligatoires', () => {
      const { compiled } = setup(MINOR);
      const section = byTestId(compiled, 'guardians') as HTMLElement;

      for (const name of ['firstName', 'lastName']) {
        const input = section.querySelector(
          `[formControlName="${name}"]`,
        ) as HTMLInputElement;
        expect(input.required).toBe(true);
      }
    });

    it('affiche la section avec la mention pour un compte mineur', () => {
      const { compiled } = setup(MINOR);
      const section = byTestId(compiled, 'guardians') as HTMLElement;

      expect(section.textContent).toContain(
        "Ces coordonnées permettent au club de joindre un parent ou un responsable légal en cas de besoin. Pour l'instant, elles ne sont visibles que par vous sur cette page. Elles sont effacées automatiquement à vos 18 ans. Pour toute question sur ces données, adressez-vous au bureau du club.",
      );
      expect(allByTestId(section, 'guardian')).toHaveLength(1);
      expect(
        (section.querySelector('[formControlName="phone"]') as HTMLInputElement)
          .value,
      ).toBe('06 12 34 56 78');
    });

    it('rappelle la règle de joignabilité et propose « Retirer »', () => {
      const { compiled } = setup(MINOR);
      const guardian = byTestId(compiled, 'guardian') as HTMLElement;

      expect(guardian.textContent).toContain('Contact 1');
      expect(byTestId(guardian, 'guardian-hint')?.textContent?.trim()).toBe(
        "Téléphone ou email : au moins l'un des deux.",
      );
      const remove = byTestId(guardian, 'remove-guardian');
      expect(remove?.textContent).toContain('Retirer');
      expect(remove?.getAttribute('aria-label')).toBe('Retirer le contact 1');
      expect(byTestId(compiled, 'guardians')?.textContent).toContain(
        'Facultatif · 2 au maximum',
      );
    });

    it('isole la saisie automatique de chaque contact de celle du titulaire', () => {
      const { compiled } = setup(MINOR);
      const guardian = byTestId(compiled, 'guardian') as HTMLElement;

      expect(
        ['firstName', 'lastName', 'phone', 'email'].map((name) =>
          guardian
            .querySelector(`[formControlName="${name}"]`)
            ?.getAttribute('autocomplete'),
        ),
      ).toEqual([
        'section-guardian0 given-name',
        'section-guardian0 family-name',
        'section-guardian0 tel',
        'section-guardian0 email',
      ]);
    });

    it('masque « Ajouter un contact » au deuxième contact', () => {
      const { fixture, compiled } = setup(MINOR);

      (byTestId(compiled, 'add-guardian') as HTMLButtonElement).click();
      fixture.detectChanges();

      expect(allByTestId(compiled, 'guardian')).toHaveLength(2);
      expect(byTestId(compiled, 'add-guardian')).toBeNull();
    });

    it('retire un contact', () => {
      const { fixture, compiled } = setup(MINOR);

      (byTestId(compiled, 'remove-guardian') as HTMLButtonElement).click();
      fixture.detectChanges();

      expect(allByTestId(compiled, 'guardian')).toHaveLength(0);
      expect(saveButton(compiled).disabled).toBe(false);
    });

    it('exige un téléphone ou un email pour chaque contact', () => {
      const { fixture, compiled } = setup(MINOR);
      const guardian = byTestId(compiled, 'guardian') as HTMLElement;

      setInput(guardian, '[formControlName="phone"]', '');
      fixture.detectChanges();

      expect(saveButton(compiled).disabled).toBe(true);
      expect(byTestId(guardian, 'guardian-hint')?.textContent?.trim()).toBe(
        'Indiquez un téléphone ou un email.',
      );

      setInput(guardian, '[formControlName="email"]', 'marie@example.fr');
      fixture.detectChanges();
      expect(saveButton(compiled).disabled).toBe(false);
    });
  });

  describe('contacts parents en format compact', () => {
    it('replie un contact enregistré en résumé, rouvert au tap', () => {
      const { fixture, compiled } = setup(MINOR, { compact: true });
      const guardian = byTestId(compiled, 'guardian') as HTMLElement;
      const summary = byTestId(guardian, 'guardian-summary') as HTMLElement;

      expect(summary.textContent).toContain('Marie Aguirre');
      expect(summary.textContent).toContain('06 12 34 56 78');
      expect(guardian.querySelector('[formControlName="phone"]')).toBeNull();

      summary.click();
      fixture.detectChanges();

      expect(byTestId(guardian, 'guardian-summary')).toBeNull();
      expect(
        guardian.querySelector('[formControlName="phone"]'),
      ).not.toBeNull();
      expect(document.activeElement).toBe(
        guardian.querySelector('[formControlName="firstName"]'),
      );
    });

    it('ne replie pas un contact modifié en passant en compact', () => {
      const { fixture, compiled, layout } = setup(MINOR);
      const guardian = byTestId(compiled, 'guardian') as HTMLElement;
      setInput(guardian, '[formControlName="phone"]', '');
      fixture.detectChanges();

      layout.setCompact(true);
      fixture.detectChanges();

      expect(byTestId(guardian, 'guardian-summary')).toBeNull();
      expect(byTestId(guardian, 'guardian-hint')?.textContent?.trim()).toBe(
        'Indiquez un téléphone ou un email.',
      );
    });

    it('replie de nouveau les contacts après un enregistrement', () => {
      const { fixture, compiled } = setup(MINOR, { compact: true });
      (byTestId(compiled, 'guardian-summary') as HTMLElement).click();
      fixture.detectChanges();
      setInput(compiled, '[formControlName="firstName"]', 'Léo');
      fixture.detectChanges();

      saveButton(compiled).click();
      fixture.detectChanges();

      expect(byTestId(compiled, 'guardian-summary')).not.toBeNull();
    });

    it('ouvre directement un contact ajouté', () => {
      const { fixture, compiled } = setup(MINOR, { compact: true });

      (byTestId(compiled, 'add-guardian') as HTMLButtonElement).click();
      fixture.detectChanges();
      const added = allByTestId(compiled, 'guardian')[1];

      expect(byTestId(added, 'guardian-summary')).toBeNull();
      expect(
        added.querySelector('[formControlName="firstName"]'),
      ).not.toBeNull();
    });

    it('ne replie jamais les contacts sur desktop', () => {
      const { compiled } = setup(MINOR);

      expect(byTestId(compiled, 'guardian-summary')).toBeNull();
    });
  });

  describe('enregistrement', () => {
    it('résume l’état du formulaire à côté de « Enregistrer »', () => {
      const { fixture, compiled } = setup();
      expect(saveStatus(compiled)).toBe('Aucune modification');

      setInput(compiled, '[formControlName="firstName"]', 'Jules');
      fixture.detectChanges();
      expect(saveStatus(compiled)).toBe('Modifications non enregistrées');

      setInput(compiled, '[formControlName="firstName"]', ' ');
      fixture.detectChanges();
      expect(saveStatus(compiled)).toBe('Complétez les champs signalés');
    });

    it('désactive « Enregistrer » tant que le formulaire est intact', () => {
      const { compiled } = setup();

      expect(saveButton(compiled).disabled).toBe(true);
    });

    it('envoie uniquement les champs autorisés puis rafraîchit la session', () => {
      const updated: ProfileDto = { ...MINOR, firstName: 'Léo' };
      const { fixture, compiled, profileService, auth, snackBar } =
        setup(MINOR);
      profileService.update.mockReturnValue(of(updated));

      setInput(compiled, '[formControlName="firstName"]', '  Léo ');
      const guardian = byTestId(compiled, 'guardian') as HTMLElement;
      setInput(guardian, '[formControlName="email"]', '  ');
      fixture.detectChanges();
      saveButton(compiled).click();
      fixture.detectChanges();

      expect(profileService.update).toHaveBeenCalledWith({
        firstName: 'Léo',
        lastName: 'Aguirre',
        birthDate: '2011-05-02',
        email: 'julien@pumas.fr',
        guardians: [
          {
            firstName: 'Marie',
            lastName: 'Aguirre',
            phone: '06 12 34 56 78',
            email: null,
          },
        ],
      });
      expect(profileService.update.mock.calls[0][0]).not.toHaveProperty(
        'currentPassword',
      );
      expect(auth.refresh).toHaveBeenCalledTimes(1);
      expect(snackBar.open).toHaveBeenCalledWith(
        'Profil enregistré.',
        undefined,
        { duration: 4000 },
      );
      expect(saveStatus(compiled)).toBe('Aucune modification');
      expect(
        (
          compiled.querySelector(
            '[formControlName="firstName"]',
          ) as HTMLInputElement
        ).value,
      ).toBe('Léo');
      expect(saveButton(compiled).disabled).toBe(true);
    });

    it('n’affiche aucune erreur sur un contact ajouté après un enregistrement', () => {
      const { fixture, compiled, profileService } = setup(MINOR);
      profileService.update.mockReturnValue(of({ ...MINOR, guardians: [] }));

      (byTestId(compiled, 'remove-guardian') as HTMLButtonElement).click();
      fixture.detectChanges();
      saveButton(compiled).click();
      fixture.detectChanges();
      (byTestId(compiled, 'add-guardian') as HTMLButtonElement).click();
      fixture.detectChanges();

      expect(allByTestId(compiled, 'guardian')).toHaveLength(1);
      expect(compiled.querySelectorAll('mat-error')).toHaveLength(0);
    });

    it('n’affiche pas d’erreur sur le mot de passe actuel rouvert après un enregistrement', () => {
      const { fixture, compiled, profileService } = setup();
      setInput(compiled, '[formControlName="email"]', 'julien@club.fr');
      fixture.detectChanges();
      setInput(compiled, '[formControlName="currentPassword"]', 'secret123');
      fixture.detectChanges();
      profileService.update.mockReturnValue(
        of({ ...ADULT, email: 'julien@club.fr' }),
      );
      saveButton(compiled).click();
      fixture.detectChanges();
      setInput(compiled, '[formControlName="email"]', 'autre@club.fr');
      fixture.detectChanges();

      expect(
        compiled.querySelector('[formControlName="currentPassword"]'),
      ).not.toBeNull();
      expect(compiled.querySelectorAll('mat-error')).toHaveLength(0);
    });

    it("envoie le mot de passe actuel quand l'email change", () => {
      const { fixture, compiled, profileService } = setup();

      setInput(compiled, '[formControlName="email"]', 'julien@club.fr');
      fixture.detectChanges();
      setInput(compiled, '[formControlName="currentPassword"]', 'secret123');
      fixture.detectChanges();
      saveButton(compiled).click();

      expect(profileService.update).toHaveBeenCalledWith(
        expect.objectContaining({
          email: 'julien@club.fr',
          currentPassword: 'secret123',
        }),
      );
    });

    function failSave(code: string) {
      const ctx = setup();
      ctx.profileService.update.mockReturnValue(
        throwError(() => httpError(code)),
      );
      setInput(ctx.compiled, '[formControlName="email"]', 'julien@club.fr');
      ctx.fixture.detectChanges();
      setInput(
        ctx.compiled,
        '[formControlName="currentPassword"]',
        'wrong-pass',
      );
      ctx.fixture.detectChanges();
      saveButton(ctx.compiled).click();
      ctx.fixture.detectChanges();
      return ctx;
    }

    it('signale un mot de passe actuel incorrect sous son champ', () => {
      const { fixture, compiled, auth, snackBar } = failSave(
        AUTH_ERROR_CODES.INVALID_CURRENT_PASSWORD,
      );

      expect(fieldError(compiled, 'currentPassword')).toBe(
        'Mot de passe actuel incorrect.',
      );
      expect(byTestId(compiled, 'save-error')).toBeNull();
      expect(auth.refresh).not.toHaveBeenCalled();
      expect(snackBar.open).not.toHaveBeenCalled();
      expect(
        (
          compiled.querySelector(
            '[formControlName="currentPassword"]',
          ) as HTMLInputElement
        ).value,
      ).toBe('wrong-pass');
      expect(saveButton(compiled).disabled).toBe(true);

      setInput(compiled, '[formControlName="currentPassword"]', 'right-pass');
      fixture.detectChanges();
      expect(fieldError(compiled, 'currentPassword')).toBeUndefined();
      expect(saveButton(compiled).disabled).toBe(false);
    });

    it('signale un email déjà utilisé sous son champ', () => {
      const { compiled } = failSave(AUTH_ERROR_CODES.EMAIL_ALREADY_USED);

      expect(fieldError(compiled, 'email')).toBe('Cet email est déjà utilisé.');
      expect(byTestId(compiled, 'save-error')).toBeNull();
      expect(
        (
          compiled.querySelector(
            '[formControlName="currentPassword"]',
          ) as HTMLInputElement
        ).value,
      ).toBe('wrong-pass');
    });

    it('marque la date refusée (mineur → majeur) jusqu’à sa modification', () => {
      const { fixture, compiled } = failSave(
        AUTH_ERROR_CODES.MINOR_TO_ADULT_FORBIDDEN,
      );
      const birthField = compiled
        .querySelector('[formControlName="birthDate"]')
        ?.closest('mat-form-field');

      expect(birthField?.classList).toContain('mat-form-field-invalid');
      expect(saveButton(compiled).disabled).toBe(true);

      setInput(compiled, '[formControlName="birthDate"]', '1998-03-15');
      fixture.detectChanges();
      expect(birthField?.classList).not.toContain('mat-form-field-invalid');
      expect(saveButton(compiled).disabled).toBe(false);
    });

    it('efface le bandeau à la première modification', () => {
      const { fixture, compiled } = failSave('SOMETHING_ELSE');
      expect(byTestId(compiled, 'save-error')).not.toBeNull();

      setInput(compiled, '[formControlName="firstName"]', 'Jules');
      fixture.detectChanges();

      expect(byTestId(compiled, 'save-error')).toBeNull();
    });

    it.each([
      [
        AUTH_ERROR_CODES.MINOR_TO_ADULT_FORBIDDEN,
        'Cette date de naissance vous rendrait majeur. Seul le bureau du club peut faire ce changement : contactez-le.',
      ],
      ['SOMETHING_ELSE', 'Enregistrement impossible, réessayez plus tard.'],
    ])('affiche le bandeau de l’erreur %s', (code, message) => {
      const { compiled, auth } = failSave(code);

      expect(byTestId(compiled, 'save-error')?.textContent?.trim()).toBe(
        message,
      );
      expect(auth.refresh).not.toHaveBeenCalled();
    });
  });
});
