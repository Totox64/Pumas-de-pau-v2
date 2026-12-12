import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { StatsDestinationDto } from '@pumas/shared-contracts';
import { of, throwError } from 'rxjs';
import { StatsService } from '../../../core/stats/stats.service';
import { StatsDestinations } from './stats-destinations';

function setup(
  destinations: StatsDestinationDto[] | Error,
  active: string | null,
) {
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      {
        provide: StatsService,
        useValue: {
          destinations: () =>
            destinations instanceof Error
              ? throwError(() => destinations)
              : of(destinations),
        },
      },
    ],
  });
  const fixture = TestBed.createComponent(StatsDestinations);
  fixture.componentRef.setInput('active', active);
  fixture.detectChanges();
  return fixture.nativeElement as HTMLElement;
}

describe('StatsDestinations', () => {
  it('n’affiche rien quand la requête des destinations échoue', () => {
    const el = setup(new Error('500'), 'self');
    expect(el.querySelector('[role="group"]')).toBeNull();
  });

  it('n’affiche pas la rangée avec une seule destination', () => {
    const el = setup(
      [{ kind: 'self', id: 'u1', label: 'Peio Lasserre' }],
      'self',
    );
    expect(el.querySelector('[role="group"]')).toBeNull();
    expect(el.querySelectorAll('a').length).toBe(0);
  });

  it('affiche Moi, les enfants puis les équipes, la destination active marquée', () => {
    const el = setup(
      [
        { kind: 'self', id: 'u1', label: 'Peio Lasserre' },
        { kind: 'child', id: 'c1', label: 'Iban Duhalde' },
        { kind: 'team', id: 't1', label: 'Seniors R1 Baseball' },
      ],
      'child:c1',
    );
    const group = el.querySelector('[role="group"]');
    expect(group?.getAttribute('aria-label')).toBe('Stats affichées');
    const links = Array.from(el.querySelectorAll('a'));
    expect(
      links.map((a) => a.textContent?.replace(/\s+/g, ' ').trim()),
    ).toEqual([
      'person Moi',
      'person Iban Duhalde',
      'groups Seniors R1 Baseball',
    ]);
    expect(links.map((a) => a.getAttribute('href'))).toEqual([
      '/stats/joueur/u1',
      '/stats/joueur/c1',
      '/stats/equipe/t1',
    ]);
    expect(links.map((a) => a.getAttribute('aria-current'))).toEqual([
      null,
      'page',
      null,
    ]);
  });
});
