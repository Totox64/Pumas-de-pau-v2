/** « Autre » events on the showcase: names, team filter, dot, legal text. */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { TestBed } from '@angular/core/testing';
import type { PublicEventDto } from '@pumas/shared-contracts';
import { filterByTeam, teamOptions } from '../pages/calendar/calendar-state';
import { CalendarGrid } from '../pages/calendar/calendar-grid';
import { DayList } from '../pages/calendar/day-list';
import { PRIVACY_POLICY } from '../pages/legal/privacy-policy.content';
import { showTeam } from './event-format';

const event = (p: Partial<PublicEventDto>): PublicEventDto => ({
  id: 'e',
  type: 'autre',
  title: 'Assemblée générale',
  teamName: 'U11, U13',
  teamNames: ['U11', 'U13'],
  startsAt: '2027-01-16T18:30',
  endsAt: '2027-01-16T20:30',
  location: null,
  ...p,
});
const SHARED = event({ id: 'shared' });
const NONE = event({ id: 'none', teamName: '', teamNames: [] });
const TRAINING = event({
  id: 'training',
  type: 'entrainement',
  title: 'Entraînement U13',
  teamName: 'U13',
  teamNames: undefined,
});

describe('filtre par équipe', () => {
  it('liste les équipes une par une, sans entrée vide', () => {
    expect(teamOptions([SHARED, NONE, TRAINING], null)).toEqual(['U11', 'U13']);
  });

  it('garde un « Autre » parmi d’autres équipes et écarte celui sans équipe', () => {
    const ids = (team: string | null) =>
      filterByTeam([SHARED, NONE, TRAINING], team).map((e) => e.id);
    expect(ids('U13')).toEqual(['shared', 'training']);
    expect(ids('U11')).toEqual(['shared']);
    expect(ids(null)).toEqual(['shared', 'none', 'training']);
  });
});

describe('noms des équipes', () => {
  it('toujours affichés pour un « Autre », même repris dans le titre', () => {
    expect(
      showTeam(
        event({ title: 'Photo U11', teamNames: ['U11'], teamName: 'U11' }),
      ),
    ).toBe(true);
    expect(showTeam(NONE)).toBe(false);
    expect(showTeam(TRAINING)).toBe(false);
  });

  function dayList(events: PublicEventDto[]) {
    const fixture = TestBed.createComponent(DayList);
    fixture.componentRef.setInput('date', '2027-01-16');
    fixture.componentRef.setInput('events', events);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  it('liste du jour : type « Autre » et noms ; rien sans équipe', () => {
    const shared = dayList([SHARED]);
    expect(shared.querySelector('.item-type')?.textContent).toContain('Autre');
    expect(shared.querySelector('.item-team')?.textContent).toBe('U11, U13');
    expect(shared.querySelector('.dot')?.getAttribute('data-type')).toBe(
      'autre',
    );
    expect(dayList([NONE]).querySelector('.item-team')).toBeNull();
  });

  it('grille : la ligne d’équipes disparaît sans équipe', () => {
    const fixture = TestBed.createComponent(CalendarGrid);
    fixture.componentRef.setInput('month', '2027-01');
    fixture.componentRef.setInput('today', '2027-01-12');
    fixture.componentRef.setInput('byDate', new Map([['2027-01-16', [NONE]]]));
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('.cell-event-title')).not.toBeNull();
    expect(el.querySelector('.cell-event-team')).toBeNull();
  });

  it('point en anneau pour un « Autre »', () => {
    const scss = readFileSync(
      join(__dirname, '../pages/calendar/_event-dot.scss'),
      'utf8',
    );
    expect(scss).toMatch(/&\[data-type='autre'\] \{[^}]*border:/);
  });
});

describe('politique de confidentialité — « Autre »', () => {
  const text = PRIVACY_POLICY.sections
    .flatMap((s) =>
      s.blocks.flatMap((b) => (b.kind === 'list' ? b.items : b.segments)),
    )
    .join(' ');

  it('couvre les présences des invités par équipe ou par rôle', () => {
    expect(text).toContain(
      'Présences aux autres évènements du club : réponse présent ou absent de chaque personne invitée, joueur d’une équipe ou titulaire d’un rôle, donnée par elle-même ou par son parent, ou saisie par un coach ou par le bureau.',
    );
  });

  it('dit que le bureau et les invités par rôle lisent la liste', () => {
    expect(text).toContain(
      'La liste nominative d’un autre évènement est lue par le bureau, par les personnes invitées, à un titre d’équipe ou de rôle, et par les parents des joueurs invités, noms des mineurs compris. Un coach ne lit que les joueurs de ses équipes, sauf s’il est lui-même invité sans coacher aucune des équipes de l’évènement.',
    );
  });
});
