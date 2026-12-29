/** The « Autre » type of the event dialog. */
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { provideHttpClient } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { MatTooltip } from '@angular/material/tooltip';
import { By } from '@angular/platform-browser';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { vi } from 'vitest';
import {
  EMPTY_REQUIREMENT,
  plannedInvitation,
  type EventDto,
  type EventTeamDto,
} from '@pumas/shared-contracts';
import { AuthService } from '../../core/auth/auth.service';
import { EventDialog, type EventDialogData } from './event-dialog';

const team = (id: string, name: string, editable = true): EventTeamDto => ({
  id,
  categoryId: 'c1',
  name,
  officialDefaults: null,
  editable,
  coached: editable,
  createdAt: '',
  updatedAt: '',
});
const TEAMS = [team('t1', 'U11'), team('t2', 'U13'), team('t3', 'U15', false)];
const STARTS_AT = '2027-01-30T10:00';
const base = {
  id: 'e1',
  startsAt: STARTS_AT,
  endsAt: '2027-01-30T11:30',
  meetingAt: null,
  location: null,
  notes: null,
  isPrivate: false,
  seriesId: null,
  invitation: plannedInvitation(STARTS_AT),
  createdAt: '',
  updatedAt: '',
};
const OTHER: EventDto = {
  ...base,
  type: 'autre',
  title: 'Assemblée',
  teams: [
    { id: 't1', name: 'U11', inviteesMode: 'team' },
    { id: 't2', name: 'U13', inviteesMode: 'team' },
  ],
  roles: [],
};
const TRAINING: EventDto = {
  ...base,
  type: 'entrainement',
  teamId: 't2',
  title: null,
};
const MATCH: EventDto = {
  ...base,
  type: 'match',
  teamId: 't2',
  title: null,
  officials: EMPTY_REQUIREMENT,
  locked: false,
  lockedAt: null,
  officialsValidatedAt: null,
  officialsOpening: { leadDays: 0, openAt: null, openedAt: null },
};

async function setup(
  data: Partial<EventDialogData> = {},
  roles: string[] = ['bureau-admin'],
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
          initialDate: '2027-01-30',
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
  const fixture = TestBed.createComponent(EventDialog);
  const c = fixture.componentInstance;
  const el = fixture.nativeElement as HTMLElement;
  const settle = async () => {
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  };
  await settle();
  const form = c['form'];
  const set = async (patch: Parameters<typeof form.patchValue>[0]) => {
    for (const [key, value] of Object.entries(patch)) {
      form.get(key)?.setValue(value);
      await settle();
    }
  };
  const q = (selector: string) => el.querySelector<HTMLElement>(selector);
  const text = (selector: string) =>
    q(selector)?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
  const toggle = (label: string) =>
    Array.from(
      el.querySelectorAll<HTMLButtonElement>('.dlg__toggle button'),
    ).find((b) => b.textContent?.trim() === label) as HTMLButtonElement;
  const reason = () => c['primaryAction']().disabledReason;
  const blocked = () => !!c['primaryAction']().disabled;
  return {
    fixture,
    c,
    el,
    q,
    text,
    set,
    settle,
    toggle,
    reason,
    blocked,
    http: TestBed.inject(HttpTestingController),
  };
}

const errors = (el: HTMLElement) =>
  Array.from(el.querySelectorAll('mat-error')).map((e) =>
    e.textContent?.trim(),
  );
const NO_PARTICIPANT = 'Choisissez au moins une équipe ou un rôle.';
const NO_TITLE = 'Le titre est obligatoire pour un évènement « Autre ».';

describe('EventDialog — « Autre »', () => {
  it('propose les trois types', async () => {
    const { el } = await setup();
    expect(
      Array.from(el.querySelectorAll('.dlg__toggle button')).map((b) =>
        b.textContent?.trim(),
      ),
    ).toEqual(['Match', 'Entraînement', 'Autre']);
  });

  it('le bureau a un champ unique équipes et rôles, l’équipe du type précédent cochée', async () => {
    const ctx = await setup();
    expect(ctx.q('app-event-participants-field')).toBeNull();

    await ctx.set({ type: 'autre' });

    expect(ctx.q('[formcontrolname="teamId"]')).toBeNull();
    expect(ctx.text('app-event-participants-field mat-label')).toContain(
      'Équipes et rôles',
    );
    expect(ctx.text('app-event-participants-field .mat-mdc-select-value')).toBe(
      'U11',
    );
  });

  it('un coach n’a que ses équipes, sans rôle', async () => {
    const ctx = await setup({}, ['coach']);
    await ctx.set({ type: 'autre' });

    expect(ctx.text('app-event-participants-field mat-label')).toBe('Équipes');
    expect(ctx.c['editableTeams'].map((t) => t.id)).toEqual(['t1', 't2']);
    await ctx.set({ teamIds: [] });
    expect(errors(ctx.el)).toContain('Choisissez au moins une équipe.');
  });

  it('ni officiels ni répétition hebdomadaire', async () => {
    const ctx = await setup({}, ['bureau-admin', 'officiel-admin']);
    await ctx.set({ type: 'autre' });

    expect(ctx.q('[data-testid="officials-panel"]')).toBeNull();
    expect(ctx.q('[data-testid="repeat-fields"]')).toBeNull();
    expect(ctx.q('[data-testid="attendance-panel"]')).not.toBeNull();
    expect(ctx.q('[data-testid="is-private"]')).not.toBeNull();
  });

  it('sans équipe ni rôle ni titre : les deux le disent, la raison est celle des participants', async () => {
    const ctx = await setup();
    await ctx.set({ type: 'autre', teamIds: [] });

    expect(errors(ctx.el)).toEqual([NO_PARTICIPANT, NO_TITLE]);
    expect(ctx.blocked()).toBe(true);
    expect(ctx.reason()).toBe(NO_PARTICIPANT);

    await ctx.set({ roles: ['coach'] });
    expect(errors(ctx.el)).toEqual([NO_TITLE]);
    expect(ctx.reason()).toBe(NO_TITLE);

    await ctx.set({ title: '   ' });
    expect(ctx.blocked()).toBe(true);

    await ctx.set({ title: 'Réunion' });
    expect(ctx.blocked()).toBe(false);
    expect(ctx.reason()).toBeNull();
    ctx.c['save']();
    expect(ctx.http.expectOne('/api/events').request.body).toMatchObject({
      type: 'autre',
      title: 'Réunion',
      teamIds: [],
      roles: ['coach'],
    });
  });

  it('match et entraînement restent sans titre obligatoire', async () => {
    const ctx = await setup();
    await ctx.set({ type: 'autre' });
    await ctx.set({ type: 'entrainement' });

    expect(ctx.blocked()).toBe(false);
    expect(errors(ctx.el)).toEqual([]);
  });

  it('match et entraînement grisés sauf avec une équipe et aucun rôle, raison en infobulle', async () => {
    const ctx = await setup();
    const tooltips = () =>
      ctx.fixture.debugElement
        .queryAll(By.css('.dlg__toggle mat-button-toggle'))
        .map((t) => t.injector.get(MatTooltip).message);
    const off = (label: string) =>
      ctx.toggle(label).getAttribute('aria-disabled') === 'true';
    await ctx.set({ type: 'autre' });
    expect(off('Match')).toBe(false);
    expect(tooltips()).toEqual(['', '', '']);

    for (const patch of [
      { teamIds: ['t1', 't2'] },
      { teamIds: ['t1'], roles: ['coach' as const] },
      { teamIds: [], roles: [] },
    ]) {
      await ctx.set(patch);
      expect(off('Match')).toBe(true);
      expect(off('Entraînement')).toBe(true);
      expect(off('Autre')).toBe(false);
      const why = 'Match et Entraînement : une seule équipe et aucun rôle.';
      expect(tooltips()).toEqual([why, why, '']);
      expect(ctx.el.textContent).not.toContain(why);
      ctx.toggle('Match').click();
      expect(ctx.c['form'].controls.type.value).toBe('autre');
    }
  });

  it('au retour, l’équipe unique revient dans « Équipe »', async () => {
    const ctx = await setup();
    await ctx.set({ type: 'autre' });
    await ctx.set({ teamIds: ['t2'] });
    await ctx.set({ type: 'match' });

    expect(ctx.c['form'].controls.teamId.value).toBe('t2');
    ctx.c['save']();
    const body = ctx.http.expectOne('/api/events').request.body;
    expect(body).toMatchObject({ type: 'match', teamId: 't2' });
    expect(body.teamIds).toBeUndefined();
    expect(body.roles).toBeUndefined();
  });

  it('« Tous » coché : toutes les équipes et les cinq rôles partent', async () => {
    const ctx = await setup();
    const roles = [
      'bureau-admin',
      'officiel-admin',
      'coach',
      'officiel',
      'parent',
    ];
    await ctx.set({
      type: 'autre',
      title: 'Fête',
      teamIds: ['t1', 't2', 't3'],
    });
    await ctx.set({ roles: roles as never });
    ctx.c['save']();

    expect(ctx.http.expectOne('/api/events').request.body).toMatchObject({
      teamIds: ['t1', 't2', 't3'],
      roles,
      inviteesMode: 'team',
    });
  });

  it('résumé des présences et invités par rôle', async () => {
    const ctx = await setup();
    await ctx.set({ type: 'autre', teamIds: ['t1', 't2'] });
    await ctx.set({ roles: ['bureau-admin', 'coach'] });
    expect(ctx.text('[data-testid="attendance-summary"]')).toBe(
      'Toutes les équipes, Bureau, Coach · 7 jours avant',
    );
    expect(ctx.el.textContent).not.toContain('tous invités');

    await ctx.set({ teamIds: [], roles: ['coach'] });
    expect(ctx.q('[data-testid="invitees-mode"]')).toBeNull();
    expect(ctx.text('[data-testid="attendance-summary"]')).toBe(
      'Coach · 7 jours avant',
    );
    expect(ctx.el.textContent).not.toContain('Tous les comptes');
  });

  it('sélection : joueurs des équipes groupés ; une équipe retirée sort les siens', async () => {
    const ctx = await setup();
    await ctx.set({ type: 'autre', title: 'Fête', teamIds: ['t1', 't2'] });
    await ctx.set({ inviteesMode: 'selection' });
    const request = ctx.http.expectOne(
      (r) => r.url === '/api/events/autre/joueurs',
    );
    expect(request.request.params.getAll('teamId')).toEqual(['t1', 't2']);
    const player = (userId: string, teamIds: string[]) => ({
      userId,
      firstName: userId,
      lastName: 'Nom',
      teamIds,
    });
    request.flush({
      players: [
        player('a', ['t1']),
        player('both', ['t1', 't2']),
        player('b', ['t2']),
      ],
    });
    await ctx.set({ inviteeIds: ['a', 'both', 'b'] });
    expect(ctx.el.querySelectorAll('.picker__group').length).toBe(2);

    await ctx.set({ teamIds: ['t2'] });
    ctx.http.expectOne((r) => r.url === '/api/events/autre/joueurs');
    ctx.c['save']();
    expect(ctx.http.expectOne('/api/events').request.body).toMatchObject({
      inviteesMode: 'selection',
      inviteeIds: ['both', 'b'],
    });
  });

  it('modification sans toucher aux invités : le mode n’est pas renvoyé', async () => {
    const ctx = await setup({ mode: 'edit', event: OTHER });
    await ctx.set({ title: 'Assemblée générale' });
    ctx.c['save']();

    const body = ctx.http.expectOne('/api/events/e1').request.body;
    expect(body).toMatchObject({
      type: 'autre',
      title: 'Assemblée générale',
      teamIds: ['t1', 't2'],
      roles: [],
    });
    expect(body.inviteesMode).toBeUndefined();
    expect(body.inviteeIds).toBeUndefined();
  });

  it('modification des invités : le mode choisi est envoyé', async () => {
    const ctx = await setup({ mode: 'edit', event: OTHER });
    ctx.c['chooseMode']('team');
    ctx.c['save']();

    expect(ctx.http.expectOne('/api/events/e1').request.body.inviteesMode).toBe(
      'team',
    );
  });

  it('sélection prévue relue sur les invités joueurs', async () => {
    const event: EventDto = {
      ...OTHER,
      invitation: { ...base.invitation, mode: 'selection' },
    };
    const ctx = await setup({ mode: 'edit', event });
    ctx.http.expectOne('/api/events/e1/presences').flush({
      attendance: {
        invitees: [
          { userId: 'a', teamIds: ['t1'] },
          { userId: 'role-only', roles: ['coach'] },
        ],
        coach: { teamPlayers: [{ userId: 'a', teamIds: ['t1'] }] },
      },
    });
    await ctx.settle();

    expect(ctx.c['form'].controls.inviteeIds.value).toEqual(['a']);
  });

  it('match sans titre changé en « Autre » : message, bouton grisé, officiels annoncés', async () => {
    const ctx = await setup({ mode: 'edit', event: MATCH });
    await ctx.set({ type: 'autre' });

    expect(errors(ctx.el)).toContain(NO_TITLE);
    expect(ctx.blocked()).toBe(true);
    expect(ctx.text('[data-testid="change-notes"]')).toBe(
      'Le besoin en officiels et les réponses d’officiat seront effacés.',
    );
  });

  it('équipe ajoutée : l’encadré l’annonce', async () => {
    const ctx = await setup({ mode: 'edit', event: OTHER });
    expect(ctx.q('[data-testid="change-notes"]')).toBeNull();
    await ctx.set({ teamIds: ['t1', 't2', 't3'] });

    expect(ctx.text('[data-testid="change-notes"]')).toContain(
      'U15 : ses joueurs seront invités.',
    );
  });

  it('un entraînement changé en « Autre » sans toucher aux invités n’envoie pas de mode', async () => {
    const ctx = await setup({ mode: 'edit', event: TRAINING }, ['coach']);
    await ctx.set({ type: 'autre', title: 'Photo' });
    ctx.c['save']();

    const body = ctx.http.expectOne('/api/events/e1').request.body;
    expect(body).toMatchObject({ type: 'autre', teamIds: ['t2'], roles: [] });
    expect(body.inviteesMode).toBeUndefined();
  });

  it('équipe ajoutée en sélection : l’encadré n’annonce que les joueurs cochés', async () => {
    const ctx = await setup({ mode: 'edit', event: OTHER });
    await ctx.set({ teamIds: ['t1', 't2', 't3'] });
    ctx.c['chooseMode']('selection');
    await ctx.settle();

    expect(ctx.text('[data-testid="change-notes"]')).toBe(
      'U15 : seuls ses joueurs cochés seront invités.',
    );
  });

  it('ligne de l’encadré au texte changé : mise à jour sans être recréée', async () => {
    const ctx = await setup({ mode: 'edit', event: OTHER });
    await ctx.set({ teamIds: ['t1', 't2', 't3'] });
    const before = ctx.q('.dlg__note');
    expect(before?.textContent?.trim()).toBe(
      'U15 : ses joueurs seront invités.',
    );
    ctx.c['chooseMode']('selection');
    await ctx.settle();

    const after = ctx.el.querySelectorAll('.dlg__note');
    expect(after).toHaveLength(1);
    expect(after[0]).toBe(before);
    expect(after[0].textContent?.trim()).toBe(
      'U15 : seuls ses joueurs cochés seront invités.',
    );
  });

  it('lignes ajoutées puis retirées : l’encadré suit, puis disparaît', async () => {
    const ctx = await setup({ mode: 'edit', event: OTHER });
    const notes = () =>
      Array.from(ctx.el.querySelectorAll('.dlg__note'), (note) =>
        note.textContent?.trim(),
      );
    const teamNote = 'U15 : ses joueurs seront invités.';
    const roleNote = 'Coach : tous les comptes de ce rôle seront invités.';

    await ctx.set({ teamIds: ['t1', 't2', 't3'] });
    await ctx.set({ roles: ['coach'] });
    expect(notes()).toEqual([teamNote, roleNote]);

    await ctx.set({ teamIds: ['t1', 't2'] });
    expect(notes()).toEqual([roleNote]);

    await ctx.set({ roles: [] });
    expect(ctx.q('[data-testid="change-notes"]')).toBeNull();
  });

  it('séance de série : les équipes et les joueurs choisis reviennent avec « Cette séance »', async () => {
    const ctx = await setup({
      mode: 'edit',
      event: { ...TRAINING, seriesId: 's1' } as EventDto,
    });
    await ctx.set({ type: 'autre', teamIds: ['t1', 't2', 't3'] });
    await ctx.set({ inviteeIds: ['p1'] });

    ctx.c['setScope']('following');
    await ctx.settle();
    ctx.c['setScope']('one');
    await ctx.settle();

    expect(ctx.c['form'].controls.type.value).toBe('autre');
    expect(ctx.c['form'].controls.teamIds.value).toEqual(['t1', 't2', 't3']);
    expect(ctx.c['form'].controls.inviteeIds.value).toEqual(['p1']);
  });

  describe('sélection d’un entraînement changé en « Autre » par le bureau', () => {
    const event: EventDto = {
      ...TRAINING,
      invitation: { ...base.invitation, mode: 'selection' },
    };
    const teams = TEAMS.map((t) => ({ ...t, coached: false }));
    const HIDDEN =
      'La sélection actuelle n’est pas affichée ici. Elle est conservée si vous ne touchez pas aux invités ; si vous cochez des joueurs, elle est remplacée par eux.';

    it('prévient qu’elle n’est pas affichée', async () => {
      const ctx = await setup({ mode: 'edit', event, teams });
      expect(ctx.q('[data-testid="hidden-selection"]')).toBeNull();
      await ctx.set({ type: 'autre', title: 'Photo' });

      expect(ctx.text('[data-testid="hidden-selection"]')).toBe(HIDDEN);
    });

    it('plus rien quand l’équipe d’origine est retirée : sa sélection sort avec elle', async () => {
      const ctx = await setup({ mode: 'edit', event, teams });
      await ctx.set({ type: 'autre', title: 'Photo', teamIds: ['t1'] });

      expect(ctx.q('[data-testid="hidden-selection"]')).toBeNull();
    });

    it('rien pour un coach de l’équipe, qui la voit', async () => {
      const ctx = await setup({ mode: 'edit', event }, ['coach']);
      await ctx.set({ type: 'autre', title: 'Photo' });

      expect(ctx.q('[data-testid="hidden-selection"]')).toBeNull();
    });
  });
});
