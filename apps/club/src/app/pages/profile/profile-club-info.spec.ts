import { TestBed } from '@angular/core/testing';
import { EMPTY_CONTACT_DETAILS } from '@pumas/shared-contracts';
import type { ProfileDto } from '@pumas/shared-contracts';
import { ProfileClubInfo } from './profile-club-info';

const PROFILE: ProfileDto = {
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
    {
      code: 'AJ',
      obtainedAt: '2024-05-20',
      validity: 'valid',
      expiresAt: '2028-05-20',
    },
    {
      code: 'AF1',
      obtainedAt: '2023-03-14',
      validity: 'valid',
      expiresAt: null,
    },
    {
      code: 'DFA',
      obtainedAt: null,
      validity: 'missing-date',
      expiresAt: null,
    },
  ],
  contactDetails: EMPTY_CONTACT_DETAILS,
};

const EMPTY: ProfileDto = {
  ...PROFILE,
  roles: [],
  licenceNumber: null,
  teams: [],
  parents: [],
  children: [],
  diplomas: [],
};

function setup(profile: ProfileDto) {
  const fixture = TestBed.createComponent(ProfileClubInfo);
  fixture.componentRef.setInput('profile', profile);
  fixture.detectChanges();
  return fixture.nativeElement as HTMLElement;
}

function byTestId(root: ParentNode, id: string): HTMLElement | null {
  return root.querySelector(`[data-testid="${id}"]`);
}

function allByTestId(root: ParentNode, id: string): HTMLElement[] {
  return Array.from(root.querySelectorAll(`[data-testid="${id}"]`));
}

describe('ProfileClubInfo', () => {
  it('states that the club manages this information', () => {
    const root = setup(PROFILE);

    expect(root.querySelector('h2')?.textContent).toContain(
      'Informations du club',
    );
    expect(root.textContent).toContain(
      'Ces informations sont tenues par le bureau du club et ne se modifient pas depuis cette page.',
    );
  });

  it('shows one chip per role, in display order', () => {
    const root = setup(PROFILE);

    expect(
      allByTestId(root, 'role').map((chip) => chip.textContent?.trim()),
    ).toEqual(['Coach', 'Officiel']);
  });

  it('shows teams and licence', () => {
    const root = setup(PROFILE);

    expect(byTestId(root, 'teams')?.textContent).toContain(
      'Pumas 1, Pumas Softball',
    );
    expect(byTestId(root, 'licence')?.textContent).toContain('123456');
  });

  it('n’affiche aucune catégorie', () => {
    const root = setup(PROFILE);

    expect(byTestId(root, 'category')).toBeNull();
    expect(root.textContent).not.toContain('Catégorie');
  });

  it('un coach joueur lit ses deux listes', () => {
    const root = setup({
      ...PROFILE,
      roles: ['coach', 'joueur'],
      playedTeams: [
        { id: 't3', name: 'Seniors' },
        { id: 't4', name: 'Softball' },
      ],
    });

    expect(byTestId(root, 'teams')?.textContent).toContain(
      'Pumas 1, Pumas Softball',
    );
    expect(byTestId(root, 'played-teams')?.textContent).toContain(
      'Seniors, Softball',
    );
    expect(root.textContent).toContain('Équipes coachées');
    expect(root.textContent).toContain('Équipes jouées');
  });

  it('sans le rôle, la ligne est absente', () => {
    const root = setup({
      ...PROFILE,
      roles: ['joueur'],
      playedTeams: [{ id: 't3', name: 'Seniors' }],
    });

    expect(root.textContent).not.toContain('Équipes coachées');
    expect(byTestId(root, 'teams')).toBeNull();
    expect(byTestId(root, 'played-teams')?.textContent).toContain('Seniors');
    const coach = setup({ ...PROFILE, roles: ['coach'] });
    expect(byTestId(coach, 'played-teams')).toBeNull();
  });

  it('shows the defaults and hides the diplomas when there are none', () => {
    const root = setup(EMPTY);

    expect(allByTestId(root, 'role')).toHaveLength(0);
    expect(byTestId(root, 'roles')?.textContent).toContain(
      'Aucun rôle attribué',
    );
    expect(byTestId(root, 'teams')).toBeNull();
    expect(byTestId(root, 'played-teams')).toBeNull();
    expect(byTestId(root, 'licence')?.textContent).toContain('Non renseigné');
    expect(byTestId(root, 'diplomas')).toBeNull();
  });

  it('shows each diploma with its code, label, obtention date and validity', () => {
    const root = setup(PROFILE);
    const [expired, valid, permanent, missing] = allByTestId(root, 'diploma');

    expect(expired.getAttribute('data-validity')).toBe('invalid');
    expect(expired.textContent).toContain('UC Règles');
    expect(expired.textContent).toContain('Unité de compétence Règles');
    expect(expired.textContent).toContain('Obtenu le 03/09/2023');
    expect(expired.textContent).toContain('Non valide');
    expect(expired.textContent).toContain('expiré le 03/09/2025');

    expect(valid.textContent).toContain('Valide');
    expect(valid.textContent).toContain('jusqu’au 20/05/2028');

    expect(permanent.textContent).toContain('sans péremption');

    expect(missing.getAttribute('data-validity')).toBe('missing-date');
    expect(missing.textContent).toContain("Date d'obtention non saisie");
    expect(missing.textContent).toContain('Date manquante');
  });
});
