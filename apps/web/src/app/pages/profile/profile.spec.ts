import { TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideRouter } from '@angular/router';
import { AUTH_ERROR_CODES, type ProfileDto } from '@pumas/shared-contracts';
import { of, throwError } from 'rxjs';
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

function httpError(code: string): unknown {
  return { error: { error: { code, message: 'x' } } };
}

function setup(profile: ProfileDto = ADULT) {
  const profileService = {
    get: vi.fn().mockReturnValue(of(profile)),
    update: vi.fn().mockReturnValue(of(profile)),
  };
  const auth = { refresh: vi.fn().mockReturnValue(of(null)) };

  TestBed.configureTestingModule({
    imports: [Profile],
    providers: [
      provideRouter([]),
      provideNoopAnimations(),
      { provide: ProfileService, useValue: profileService },
      { provide: AuthService, useValue: auth },
    ],
  });

  const fixture = TestBed.createComponent(Profile);
  fixture.detectChanges();
  const compiled = fixture.nativeElement as HTMLElement;
  return { fixture, compiled, profileService, auth };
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

describe('Profile (page /profil)', () => {
  describe('chargement', () => {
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

  describe('informations du club (lecture seule)', () => {
    it('affiche rôles, catégorie, équipes, licence et diplômes', () => {
      const { compiled } = setup();
      const club = byTestId(compiled, 'club-info') as HTMLElement;

      expect(byTestId(club, 'roles')?.textContent).toContain('Coach, Joueur');
      expect(byTestId(club, 'category')?.textContent).toContain('Seniors');
      expect(byTestId(club, 'teams')?.textContent).toContain(
        'Pumas 1, Pumas Softball',
      );
      expect(byTestId(club, 'licence')?.textContent).toContain('123456');
      const diploma = byTestId(club, 'diploma') as HTMLElement;
      expect(diploma.textContent).toContain('Unité de compétence Règles');
      expect(diploma.textContent).toContain('03/09/2023');
      expect(diploma.textContent).toContain('Non valide');
      expect(diploma.textContent).toContain("jusqu'au 03/09/2025");
      expect(club.textContent).toContain(
        'Ces informations sont gérées par le club.',
      );
    });

    it('affiche les valeurs par défaut et masque les diplômes si aucun', () => {
      const { compiled } = setup(MINOR);
      const club = byTestId(compiled, 'club-info') as HTMLElement;

      expect(byTestId(club, 'roles')?.textContent).toContain(
        'Aucun rôle attribué',
      );
      expect(byTestId(club, 'category')?.textContent).toContain(
        'Non renseignée',
      );
      expect(byTestId(club, 'teams')?.textContent).toContain('Aucune équipe');
      expect(byTestId(club, 'licence')?.textContent).toContain('Non renseigné');
      expect(byTestId(club, 'diplomas')).toBeNull();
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
      expect(guardian.textContent).toContain(
        'Indiquez un téléphone ou un email.',
      );

      setInput(guardian, '[formControlName="email"]', 'marie@example.fr');
      fixture.detectChanges();
      expect(saveButton(compiled).disabled).toBe(false);
    });
  });

  describe('enregistrement', () => {
    it('désactive « Enregistrer » tant que le formulaire est intact', () => {
      const { compiled } = setup();

      expect(saveButton(compiled).disabled).toBe(true);
    });

    it('envoie uniquement les champs autorisés puis rafraîchit la session', () => {
      const updated: ProfileDto = { ...MINOR, firstName: 'Léo' };
      const { fixture, compiled, profileService, auth } = setup(MINOR);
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
      expect(byTestId(compiled, 'save-success')?.textContent).toContain(
        'Profil enregistré.',
      );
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

    it.each([
      [
        AUTH_ERROR_CODES.INVALID_CURRENT_PASSWORD,
        'Mot de passe actuel incorrect.',
      ],
      [AUTH_ERROR_CODES.EMAIL_ALREADY_USED, 'Cet email est déjà utilisé.'],
      [
        AUTH_ERROR_CODES.MINOR_TO_ADULT_FORBIDDEN,
        'Seul le bureau peut modifier cette date de naissance. Contactez le bureau du club.',
      ],
      ['SOMETHING_ELSE', 'Enregistrement impossible, réessayez plus tard.'],
    ])('affiche le message de l’erreur %s', (code, message) => {
      const { fixture, compiled, profileService, auth } = setup();
      profileService.update.mockReturnValue(throwError(() => httpError(code)));

      setInput(compiled, '[formControlName="email"]', 'julien@club.fr');
      fixture.detectChanges();
      setInput(compiled, '[formControlName="currentPassword"]', 'wrong-pass');
      fixture.detectChanges();
      saveButton(compiled).click();
      fixture.detectChanges();

      expect(byTestId(compiled, 'save-error')?.textContent).toContain(message);
      expect(auth.refresh).not.toHaveBeenCalled();
      expect(
        (
          compiled.querySelector(
            '[formControlName="currentPassword"]',
          ) as HTMLInputElement
        ).value,
      ).toBe('wrong-pass');
    });
  });
});
