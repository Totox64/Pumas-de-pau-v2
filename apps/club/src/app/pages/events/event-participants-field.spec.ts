import { OverlayContainer } from '@angular/cdk/overlay';
import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import type { InvitableRole } from '@pumas/shared-contracts';
import { EventParticipantsField } from './event-participants-field';

const TEAMS = [
  { id: 't1', name: 'U11' },
  { id: 't2', name: 'U13' },
];

@Component({
  imports: [EventParticipantsField],
  template: `<app-event-participants-field
    [teams]="teams"
    [rolesOffered]="rolesOffered()"
    [error]="error()"
    [(teamIds)]="teamIds"
    [(roles)]="roles"
  />`,
})
class Host {
  readonly teams = TEAMS;
  readonly rolesOffered = signal(true);
  readonly error = signal<string | null>(null);
  readonly teamIds = signal<readonly string[]>([]);
  readonly roles = signal<readonly InvitableRole[]>([]);
}

async function setup(prepare: (host: Host) => void = () => undefined) {
  TestBed.configureTestingModule({
    imports: [Host],
    providers: [provideNoopAnimations()],
  });
  const fixture = TestBed.createComponent(Host);
  const host = fixture.componentInstance;
  prepare(host);
  const el = fixture.nativeElement as HTMLElement;
  const overlay = TestBed.inject(OverlayContainer).getContainerElement();
  const settle = async () => {
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  };
  await settle();
  const trigger = () =>
    el.querySelector<HTMLElement>('mat-select') as HTMLElement;
  const open = async () => {
    trigger().click();
    await settle();
  };
  const options = () =>
    Array.from(overlay.querySelectorAll<HTMLElement>('mat-option'));
  const text = (node: Element) => node.textContent?.trim() ?? '';
  const option = (label: string) =>
    options().find((o) => text(o) === label) as HTMLElement;
  const pick = async (label: string) => {
    option(label).click();
    await settle();
  };
  const all = () => options()[0];
  const state = () =>
    all().classList.contains('participants__all--partial')
      ? 'partial'
      : all().getAttribute('aria-selected') === 'true'
        ? 'checked'
        : 'empty';
  const shown = () =>
    el.querySelector('.mat-mdc-select-value')?.textContent?.trim() ?? '';
  return {
    fixture,
    host,
    el,
    overlay,
    settle,
    trigger,
    open,
    options,
    option,
    pick,
    all,
    state,
    shown,
    text,
  };
}

const ALL_ROLES: InvitableRole[] = [
  'bureau-admin',
  'officiel-admin',
  'coach',
  'officiel',
  'parent',
];

describe('EventParticipantsField', () => {
  it('« Tous », les équipes puis les rôles, titrés et sans joueur', async () => {
    const ctx = await setup();
    expect(ctx.el.querySelector('mat-label')?.textContent).toContain(
      'Équipes et rôles',
    );
    await ctx.open();
    expect(ctx.options().map(ctx.text)).toEqual([
      'Tous',
      'U11',
      'U13',
      'Bureau',
      'Admin officiels',
      'Coach',
      'Officiel',
      'Parent',
    ]);
    const titles = Array.from(
      ctx.overlay.querySelectorAll('.mat-mdc-optgroup-label'),
    ).map(ctx.text);
    expect(titles[0]).toBe('Équipes');
    expect(titles[1]).toContain('Rôles');
    expect(ctx.overlay.textContent).not.toContain('tous les comptes du rôle');
    expect(ctx.overlay.querySelectorAll('mat-divider').length).toBe(2);
  });

  it('« Tous » coche équipes et rôles, un second clic vide tout', async () => {
    const ctx = await setup();
    await ctx.open();
    await ctx.pick('Tous');
    expect(ctx.host.teamIds()).toEqual(['t1', 't2']);
    expect(ctx.host.roles()).toEqual(ALL_ROLES);
    expect(ctx.state()).toBe('checked');
    expect(ctx.shown()).toBe('Tous');

    await ctx.pick('Tous');
    expect(ctx.host.teamIds()).toEqual([]);
    expect(ctx.host.roles()).toEqual([]);
    expect(ctx.state()).toBe('empty');
  });

  it('une case en moins : tiret ; la dernière cochée : « Tous » coché', async () => {
    const ctx = await setup();
    await ctx.open();
    await ctx.pick('Tous');
    await ctx.pick('U13');
    expect(ctx.state()).toBe('partial');
    expect(ctx.all().getAttribute('aria-checked')).toBe('mixed');
    expect(ctx.shown()).toBe(
      'U11 · Bureau, Admin officiels, Coach, Officiel, Parent',
    );

    await ctx.pick('U13');
    expect(ctx.state()).toBe('checked');
    expect(ctx.all().getAttribute('aria-checked')).toBeNull();
  });

  it('Ctrl+A coche tout, un second appui vide tout', async () => {
    const ctx = await setup();
    await ctx.open();
    const selectAll = async () => {
      ctx.trigger().dispatchEvent(
        new KeyboardEvent('keydown', {
          key: 'a',
          keyCode: 65,
          ctrlKey: true,
          bubbles: true,
        }),
      );
      await ctx.settle();
    };

    await selectAll();
    expect(ctx.host.teamIds()).toEqual(['t1', 't2']);
    expect(ctx.host.roles()).toEqual(ALL_ROLES);
    expect(ctx.state()).toBe('checked');

    await selectAll();
    expect(ctx.host.teamIds()).toEqual([]);
    expect(ctx.host.roles()).toEqual([]);
  });

  it('le champ fermé nomme les équipes puis les rôles', async () => {
    const ctx = await setup((host) => {
      host.teamIds.set(['t1', 't2']);
      host.roles.set(['coach', 'bureau-admin']);
    });
    expect(ctx.shown()).toBe('U11, U13 · Bureau, Coach');
  });

  it('un coach n’a ni rôles ni « Tous » : « Toutes mes équipes »', async () => {
    const ctx = await setup((host) => host.rolesOffered.set(false));
    expect(ctx.el.querySelector('mat-label')?.textContent?.trim()).toBe(
      'Équipes',
    );
    await ctx.open();
    expect(ctx.options().map(ctx.text)).toEqual([
      'Toutes mes équipes',
      'U11',
      'U13',
    ]);

    await ctx.pick('Toutes mes équipes');
    expect(ctx.host.teamIds()).toEqual(['t1', 't2']);
    expect(ctx.host.roles()).toEqual([]);
    expect(ctx.shown()).toBe('U11, U13');
  });

  it('affiche le message d’erreur sans attendre que le champ soit touché', async () => {
    const ctx = await setup((host) =>
      host.error.set('Choisissez au moins une équipe ou un rôle.'),
    );
    expect(ctx.el.querySelector('mat-error')?.textContent?.trim()).toBe(
      'Choisissez au moins une équipe ou un rôle.',
    );
    ctx.host.error.set(null);
    await ctx.settle();
    expect(ctx.el.querySelector('mat-error')).toBeNull();
  });
});
