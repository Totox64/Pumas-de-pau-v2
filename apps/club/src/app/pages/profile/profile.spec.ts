import { TestBed } from '@angular/core/testing';
import { NonNullableFormBuilder } from '@angular/forms';
import { By } from '@angular/platform-browser';
import { MatDialog } from '@angular/material/dialog';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { Router, provideRouter } from '@angular/router';
import {
  AUTH_ERROR_CODES,
  EMPTY_CONTACT_DETAILS,
  type ChildDto,
  type ProfileDto,
} from '@pumas/shared-contracts';
import { EMPTY, NEVER, of, throwError } from 'rxjs';
import { vi } from 'vitest';
import { AuthService } from '../../core/auth/auth.service';
import { ProfileService } from '../../core/profile/profile.service';
import { SnackService } from '../../shared/snack-bar/snack.service';
import { ContactDetailsFields } from '../../shared/contact-details/contact-details-fields';
import { enteredContactGroup } from '../../shared/contact-details/contact-details-form';
import { Profile } from './profile';
import { ProfileChildren } from './profile-children';

const ADULT: ProfileDto = {
  id: 'u1',
  email: 'julien@pumas.fr',
  firstName: 'Julien',
  lastName: 'Aguirre',
  birthDate: '1998-03-14',
  age: 28,
  minor: false,
  roles: ['officiel', 'coach'],
  licenceNumber: 123456,
  playedTeams: [],
  teams: [
    { id: 't1', name: 'Pumas 1' },
    { id: 't2', name: 'Pumas Softball' },
  ],
  parents: [],
  children: [],
  diplomas: [
    {
      code: 'UC_REGLE',
      obtainedAt: '2023-09-03',
      validity: 'invalid',
      expiresAt: '2025-09-03',
    },
  ],
  contactDetails: EMPTY_CONTACT_DETAILS,
};

const MINOR: ProfileDto = {
  ...ADULT,
  birthDate: '2011-05-02',
  age: 15,
  minor: true,
  roles: [],
  licenceNumber: null,
  teams: [],
  diplomas: [],
};

function httpError(code: string, status = 400): unknown {
  return { status, error: { error: { code, message: 'x' } } };
}

function setup(profile: ProfileDto = ADULT) {
  const profileService = {
    get: vi.fn().mockReturnValue(of(profile)),
    update: vi.fn().mockReturnValue(of(profile)),
  };
  const auth = {
    refresh: vi
      .fn()
      .mockReturnValue(of({ id: profile.id, roles: profile.roles })),
    clearLocalSession: vi.fn(),
  };
  const snack = { show: vi.fn(() => EMPTY) };
  const dialog = {
    open: vi.fn().mockReturnValue({ afterClosed: () => of(true) }),
  };

  TestBed.configureTestingModule({
    imports: [Profile],
    providers: [
      provideRouter([]),
      provideNoopAnimations(),
      { provide: ProfileService, useValue: profileService },
      { provide: AuthService, useValue: auth },
      { provide: SnackService, useValue: snack },
      { provide: MatDialog, useValue: dialog },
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
    snack,
    dialog,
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

function saveButton(compiled: HTMLElement): HTMLButtonElement {
  return byTestId(compiled, 'save') as HTMLButtonElement;
}

function saveStatus(compiled: HTMLElement): string | undefined {
  return byTestId(compiled, 'save-status')?.textContent?.trim();
}

/** Text of the `mat-error` under the field bound to `name`, if any. */
function fieldError(root: ParentNode, name: string): string | undefined {
  return root
    .querySelector(`[formControlName="${name}"], [data-testid="${name}"]`)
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
    it('ne fait rien localement si le chargement répond 401', () => {
      const { compiled, profileService, auth, navigate, fixture } = setup();
      profileService.get.mockReturnValue(
        throwError(() => httpError('UNAUTHENTICATED', 401)),
      );
      (fixture.componentInstance as unknown as { load(): void }).load();
      fixture.detectChanges();

      expect(byTestId(compiled, 'load-error')).toBeNull();
      expect(auth.clearLocalSession).not.toHaveBeenCalled();
      expect(navigate).not.toHaveBeenCalled();
    });

    it("ne fait rien localement si l'enregistrement répond 401", () => {
      const { fixture, compiled, profileService, auth, navigate } = setup();
      profileService.update.mockReturnValue(
        throwError(() => httpError('UNAUTHENTICATED', 401)),
      );
      setInput(compiled, '[formControlName="firstName"]', 'Jules');
      fixture.detectChanges();
      saveButton(compiled).click();
      fixture.detectChanges();

      expect(byTestId(compiled, 'save-error')).toBeNull();
      expect(auth.clearLocalSession).not.toHaveBeenCalled();
      expect(navigate).not.toHaveBeenCalled();
    });

    it('ne navigue pas quand la session disparaît après un enregistrement', () => {
      const { fixture, compiled, auth, navigate } = setup();
      auth.refresh.mockReturnValue(of(null));
      setInput(compiled, '[formControlName="firstName"]', 'Jules');
      fixture.detectChanges();
      saveButton(compiled).click();
      fixture.detectChanges();

      expect(navigate).not.toHaveBeenCalled();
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
      ).toEqual(['Identité', 'Connexion', 'Coordonnées', "Contacts d'urgence"]);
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

    it('un parent voit le refus au champ date, sans confirmation ni envoi', () => {
      const child: ChildDto = {
        id: 'k1',
        firstName: 'Hugo',
        lastName: 'Aguirre',
        birthDate: '2017-09-02',
        age: 9,
        minor: true,
        email: null,
        teams: [],
        licenceNumber: null,
        otherParent: null,
        lastBureauAdmin: false,
        contactDetails: EMPTY_CONTACT_DETAILS,
      };
      const { fixture, compiled, dialog, profileService } = setup({
        ...ADULT,
        children: [child],
      });
      makeMinor(compiled);
      fixture.detectChanges();
      saveButton(compiled).click();
      fixture.detectChanges();

      expect(dialog.open).not.toHaveBeenCalled();
      expect(profileService.update).not.toHaveBeenCalled();
      expect(fieldError(compiled, 'birthDate')).toBe(
        'Vous avez des enfants reliés : votre compte ne peut pas devenir mineur.',
      );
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
          '.profile__form [data-testid="email-current-password"]',
        );

      expect(passwordField()).toBeNull();

      setInput(compiled, '[formControlName="email"]', '  JULIEN@Pumas.fr ');
      fixture.detectChanges();
      expect(passwordField()).toBeNull();

      setInput(compiled, '[formControlName="email"]', 'julien@club.fr');
      fixture.detectChanges();
      expect(passwordField()).not.toBeNull();
      expect(saveButton(compiled).disabled).toBe(true);

      setInput(compiled, '[data-testid="email-current-password"]', 'secret123');
      fixture.detectChanges();
      expect(saveButton(compiled).disabled).toBe(false);
    });

    it('le mot de passe actuel revient masqué quand le champ réapparaît', () => {
      const { fixture, compiled } = setup();
      const field = () =>
        compiled.querySelector(
          '[data-testid="email-current-password"]',
        ) as HTMLInputElement;
      const eye = () =>
        compiled.querySelector(
          '.profile__reauth [data-testid="toggle-password"]',
        ) as HTMLButtonElement;

      setInput(compiled, '[formControlName="email"]', 'julien@club.fr');
      fixture.detectChanges();
      eye().click();
      fixture.detectChanges();
      expect(field().type).toBe('text');

      setInput(compiled, '[formControlName="email"]', 'julien@pumas.fr');
      fixture.detectChanges();
      expect(field()).toBeNull();
      setInput(compiled, '[formControlName="email"]', 'julien@club.fr');
      fixture.detectChanges();

      expect(field().type).toBe('password');
      expect(eye().querySelector('mat-icon')?.textContent?.trim()).toBe(
        'visibility',
      );
    });
  });

  describe('parents et enfants', () => {
    const CHILD: ChildDto = {
      id: 'k1',
      firstName: 'Hugo',
      lastName: 'Aguirre',
      birthDate: '2017-09-02',
      age: 9,
      minor: true,
      email: null,
      teams: [],
      licenceNumber: null,
      otherParent: null,
      lastBureauAdmin: false,
      contactDetails: EMPTY_CONTACT_DETAILS,
    };

    it('un majeur voit la carte Mes enfants, pas un mineur', () => {
      expect(byTestId(setup(ADULT).compiled, 'children')).not.toBeNull();
      TestBed.resetTestingModule();
      expect(byTestId(setup(MINOR).compiled, 'children')).toBeNull();
    });

    it('un mineur relié lit ses parents, un mineur non relié ne voit pas la carte', () => {
      const { compiled } = setup({
        ...MINOR,
        parents: [
          { firstName: 'Julien', lastName: 'Etcheverry' },
          { firstName: 'Marie', lastName: 'Etcheverry' },
        ],
      });
      const card = byTestId(compiled, 'parents');

      expect(
        Array.from(card?.querySelectorAll('dt') ?? []).map(
          (dt) => dt.textContent,
        ),
      ).toEqual(['Parent', 'Parent']);
      TestBed.resetTestingModule();
      expect(byTestId(setup(MINOR).compiled, 'parents')).toBeNull();
    });

    const OLDER: ChildDto = { ...CHILD, id: 'k0', firstName: 'Léa' };
    const childNames = (compiled: HTMLElement) =>
      Array.from(compiled.querySelectorAll('[data-testid="child"]')).map(
        (row) =>
          row.querySelector('.kid__name')?.firstChild?.textContent?.trim(),
      );
    const firstNameValue = (compiled: HTMLElement) =>
      (
        compiled.querySelector(
          '[formControlName="firstName"]',
        ) as HTMLInputElement
      ).value;

    it('un enfant créé s’ajoute en tête sans rechargement ni toucher au formulaire en cours', () => {
      const { fixture, compiled, profileService, dialog } = setup({
        ...ADULT,
        children: [OLDER],
      });
      dialog.open.mockReturnValue({ afterClosed: () => of(CHILD) });
      setInput(compiled, '[formControlName="firstName"]', 'Jules');
      fixture.detectChanges();
      (byTestId(compiled, 'add-child') as HTMLButtonElement).click();
      fixture.detectChanges();

      expect(profileService.get).toHaveBeenCalledTimes(1);
      expect(childNames(compiled)).toEqual(['Hugo Aguirre', 'Léa Aguirre']);
      expect(firstNameValue(compiled)).toBe('Jules');
      expect(saveStatus(compiled)).not.toBe('Aucune modification');
    });

    const clubRoles = (compiled: HTMLElement) =>
      compiled.querySelector('app-profile-club-info')?.textContent;

    function addChild(ctx: ReturnType<typeof setup>): void {
      ctx.dialog.open.mockReturnValue({ afterClosed: () => of(CHILD) });
      setInput(ctx.compiled, '[formControlName="firstName"]', 'Jules');
      ctx.fixture.detectChanges();
      (byTestId(ctx.compiled, 'add-child') as HTMLButtonElement).click();
      ctx.fixture.detectChanges();
    }

    it('après une création, le rôle « Parent » s’affiche sans toucher à la saisie', () => {
      const ctx = setup();
      ctx.auth.refresh.mockReturnValue(
        of({ id: ADULT.id, roles: [...ADULT.roles, 'parent'] }),
      );
      expect(clubRoles(ctx.compiled)).not.toContain('Parent');

      addChild(ctx);

      expect(ctx.auth.refresh).toHaveBeenCalledTimes(1);
      expect(ctx.profileService.get).toHaveBeenCalledTimes(1);
      expect(clubRoles(ctx.compiled)).toContain('Parent');
      expect(firstNameValue(ctx.compiled)).toBe('Jules');
      expect(saveStatus(ctx.compiled)).toBe('Modifications non enregistrées');
    });

    it('un rafraîchissement de session en échec laisse la page intacte', () => {
      const ctx = setup();
      // `refresh` never throws: it replays the previous user.
      ctx.auth.refresh.mockReturnValue(of({ id: ADULT.id, roles: [] }));
      const before = clubRoles(ctx.compiled);

      addChild(ctx);

      expect(clubRoles(ctx.compiled)).toBe(before);
      expect(childNames(ctx.compiled)).toEqual(['Hugo Aguirre']);
      expect(firstNameValue(ctx.compiled)).toBe('Jules');
    });

    it('un enfant enregistré remplace sa ligne sans rechargement', () => {
      const { fixture, compiled, profileService, dialog, auth } = setup({
        ...ADULT,
        children: [CHILD, OLDER],
      });
      dialog.open.mockReturnValue({
        afterClosed: () => of({ ...CHILD, firstName: 'Hugues' }),
      });
      (
        compiled.querySelector('[data-testid="manage-child"]') as HTMLElement
      ).click();
      fixture.detectChanges();

      expect(profileService.get).toHaveBeenCalledTimes(1);
      expect(childNames(compiled)).toEqual(['Hugues Aguirre', 'Léa Aguirre']);
      expect(auth.refresh).not.toHaveBeenCalled();
    });

    it('un autre changement recharge la liste sans toucher au formulaire en cours', () => {
      const { fixture, compiled, profileService, dialog } = setup({
        ...ADULT,
        children: [CHILD],
      });
      dialog.open.mockReturnValue({ afterClosed: () => of(true) });
      profileService.get.mockReturnValue(
        of({ ...ADULT, firstName: 'Autre', children: [OLDER] }),
      );
      setInput(compiled, '[formControlName="firstName"]', 'Jules');
      fixture.detectChanges();
      (
        compiled.querySelector('[data-testid="manage-child"]') as HTMLElement
      ).click();
      fixture.detectChanges();

      expect(profileService.get).toHaveBeenCalledTimes(2);
      expect(childNames(compiled)).toEqual(['Léa Aguirre']);
      expect(firstNameValue(compiled)).toBe('Jules');
    });

    it('un rechargement de la liste en échec est signalé', () => {
      const { fixture, compiled, profileService, dialog, snack } = setup({
        ...ADULT,
        children: [CHILD],
      });
      dialog.open.mockReturnValue({ afterClosed: () => of(true) });
      profileService.get.mockReturnValue(
        throwError(() => httpError('INTERNAL', 500)),
      );
      (
        compiled.querySelector('[data-testid="manage-child"]') as HTMLElement
      ).click();
      fixture.detectChanges();

      expect(snack.show).toHaveBeenCalledWith(
        expect.objectContaining({
          kind: 'error',
          message: 'Actualisation de la liste impossible, réessayez plus tard.',
        }),
      );
      expect(childNames(compiled)).toEqual(['Hugo Aguirre']);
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
      const { fixture, compiled, profileService, auth, snack } = setup(MINOR);
      profileService.update.mockReturnValue(of(updated));

      setInput(compiled, '[formControlName="firstName"]', '  Léo ');
      fixture.detectChanges();
      saveButton(compiled).click();
      fixture.detectChanges();

      expect(profileService.update).toHaveBeenCalledWith({
        firstName: 'Léo',
        lastName: 'Aguirre',
        birthDate: '2011-05-02',
        email: 'julien@pumas.fr',
      });
      expect(profileService.update.mock.calls[0][0]).not.toHaveProperty(
        'currentPassword',
      );
      expect(auth.refresh).toHaveBeenCalledTimes(1);
      expect(snack.show).toHaveBeenCalledWith({
        kind: 'success',
        message: 'Profil enregistré.',
        duration: 4000,
      });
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

    it('n’affiche pas d’erreur sur le mot de passe actuel rouvert après un enregistrement', () => {
      const { fixture, compiled, profileService } = setup();
      setInput(compiled, '[formControlName="email"]', 'julien@club.fr');
      fixture.detectChanges();
      setInput(compiled, '[data-testid="email-current-password"]', 'secret123');
      fixture.detectChanges();
      profileService.update.mockReturnValue(
        of({ ...ADULT, email: 'julien@club.fr' }),
      );
      saveButton(compiled).click();
      fixture.detectChanges();
      setInput(compiled, '[formControlName="email"]', 'autre@club.fr');
      fixture.detectChanges();

      expect(
        compiled.querySelector('[data-testid="email-current-password"]'),
      ).not.toBeNull();
      expect(compiled.querySelectorAll('mat-error')).toHaveLength(0);
    });

    it("envoie le mot de passe actuel quand l'email change", () => {
      const { fixture, compiled, profileService } = setup();

      setInput(compiled, '[formControlName="email"]', 'julien@club.fr');
      fixture.detectChanges();
      setInput(compiled, '[data-testid="email-current-password"]', 'secret123');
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
        '[data-testid="email-current-password"]',
        'wrong-pass',
      );
      ctx.fixture.detectChanges();
      saveButton(ctx.compiled).click();
      ctx.fixture.detectChanges();
      return ctx;
    }

    it('signale un mot de passe actuel incorrect sous son champ', () => {
      const { fixture, compiled, auth, snack } = failSave(
        AUTH_ERROR_CODES.INVALID_CURRENT_PASSWORD,
      );

      expect(fieldError(compiled, 'email-current-password')).toBe(
        'Mot de passe actuel incorrect.',
      );
      expect(byTestId(compiled, 'save-error')).toBeNull();
      expect(auth.refresh).not.toHaveBeenCalled();
      expect(snack.show).not.toHaveBeenCalled();
      expect(
        (
          compiled.querySelector(
            '[data-testid="email-current-password"]',
          ) as HTMLInputElement
        ).value,
      ).toBe('wrong-pass');
      expect(saveButton(compiled).disabled).toBe(true);

      setInput(
        compiled,
        '[data-testid="email-current-password"]',
        'right-pass',
      );
      fixture.detectChanges();
      expect(fieldError(compiled, 'email-current-password')).toBeUndefined();
      expect(saveButton(compiled).disabled).toBe(false);
    });

    it('signale un email déjà utilisé sous son champ', () => {
      const { compiled } = failSave(AUTH_ERROR_CODES.EMAIL_ALREADY_USED);

      expect(fieldError(compiled, 'email')).toBe('Cet email est déjà utilisé.');
      expect(byTestId(compiled, 'save-error')).toBeNull();
      expect(
        (
          compiled.querySelector(
            '[data-testid="email-current-password"]',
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

    it('la date refusée pour un parent s’affiche au champ', () => {
      const { compiled } = failSave(AUTH_ERROR_CODES.HAS_CHILDREN_FORBIDDEN);

      expect(fieldError(compiled, 'birthDate')).toBe(
        'Vous avez des enfants reliés : votre compte ne peut pas devenir mineur.',
      );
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

  describe('coordonnées et contacts d’urgence', () => {
    const WITH_CONTACTS: ProfileDto = {
      ...ADULT,
      contactDetails: {
        phone: '0645217890',
        address: null,
        enteredContacts: [{ name: 'Tante Rose', phone: '0611223344' }],
        emergencyContacts: [
          { name: 'Tante Rose', phone: '0611223344', parentId: null },
          { name: 'Marie Aguirre', phone: '0699887766', parentId: 'p1' },
        ],
      },
    };

    function phoneInput(compiled: HTMLElement): HTMLInputElement {
      return compiled.querySelector(
        'app-contact-details-fields input[type="tel"]',
      ) as HTMLInputElement;
    }

    it('initialise le téléphone depuis le profil', () => {
      const { compiled } = setup(WITH_CONTACTS);

      expect(phoneInput(compiled).value).toBe('06 45 21 78 90');
    });

    it('envoie les coordonnées normalisées avec l’identité', () => {
      const { fixture, compiled, profileService } = setup();
      setInput(
        compiled,
        'app-contact-details-fields input[type="tel"]',
        '06 12 34 56 78',
      );
      fixture.detectChanges();
      saveButton(compiled).click();

      expect(profileService.update).toHaveBeenCalledWith(
        expect.objectContaining({
          firstName: 'Julien',
          contactDetails: {
            phone: '0612345678',
            address: null,
            enteredContacts: [],
          },
        }),
      );
    });

    it('n’envoie pas les coordonnées quand seule l’identité change', () => {
      const { fixture, compiled, profileService } = setup(WITH_CONTACTS);
      setInput(compiled, '[formControlName="firstName"]', 'Jules');
      fixture.detectChanges();
      saveButton(compiled).click();

      expect(profileService.update).toHaveBeenCalledTimes(1);
      expect(profileService.update.mock.calls[0][0]).not.toHaveProperty(
        'contactDetails',
      );
    });

    it('compare les coordonnées aux dernières enregistrées', () => {
      const { fixture, compiled, profileService } = setup();
      profileService.update.mockReturnValue(of(WITH_CONTACTS));
      setInput(
        compiled,
        'app-contact-details-fields input[type="tel"]',
        '0645217890',
      );
      fixture.detectChanges();
      saveButton(compiled).click();
      fixture.detectChanges();
      setInput(compiled, '[formControlName="firstName"]', 'Jules');
      fixture.detectChanges();
      saveButton(compiled).click();

      expect(profileService.update).toHaveBeenCalledTimes(2);
      expect(profileService.update.mock.calls[1][0]).not.toHaveProperty(
        'contactDetails',
      );
    });

    it('bloque l’enregistrement sur un téléphone invalide', () => {
      const { fixture, compiled, profileService } = setup();
      setInput(compiled, 'app-contact-details-fields input[type="tel"]', '12');
      fixture.detectChanges();

      expect(saveButton(compiled).disabled).toBe(true);
      expect(saveStatus(compiled)).toBe('Complétez les champs signalés');
      expect(profileService.update).not.toHaveBeenCalled();
    });

    it('réinitialise le formulaire sur le profil renvoyé', () => {
      const { fixture, compiled, profileService } = setup();
      profileService.update.mockReturnValue(of(WITH_CONTACTS));
      setInput(
        compiled,
        'app-contact-details-fields input[type="tel"]',
        '0645217890',
      );
      fixture.detectChanges();
      saveButton(compiled).click();
      fixture.detectChanges();

      expect(phoneInput(compiled).value).toBe('06 45 21 78 90');
      const values = Array.from(
        compiled.querySelectorAll<HTMLInputElement>(
          'app-contact-details-fields input',
        ),
      ).map((input) => input.value);
      expect(values).toContain('Tante Rose');
      expect(values).toContain('06 11 22 33 44');
      expect(saveStatus(compiled)).toBe('Aucune modification');
    });

    it('passe les contacts des parents enregistrés, sans les contacts ajoutés', () => {
      const { fixture } = setup(WITH_CONTACTS);
      const fields = fixture.debugElement.query(
        By.directive(ContactDetailsFields),
      ).componentInstance as ContactDetailsFields;

      expect(fields.parentContacts()).toEqual([
        { name: 'Marie Aguirre', phone: '0699887766', parentId: 'p1' },
      ]);

      fields.form().controls.enteredContacts.push(
        enteredContactGroup(TestBed.inject(NonNullableFormBuilder), {
          name: 'Oncle Paul',
          phone: '0600000000',
        }),
      );
      fixture.detectChanges();

      expect(fields.parentContacts()).toHaveLength(1);
    });

    it('transmet son identifiant au parent de la carte Mes enfants', () => {
      const { fixture } = setup(ADULT);
      const children = fixture.debugElement.query(By.directive(ProfileChildren))
        .componentInstance as ProfileChildren;

      expect(children.parent()).toEqual({
        id: 'u1',
        firstName: 'Julien',
        lastName: 'Aguirre',
      });
    });
  });
});
