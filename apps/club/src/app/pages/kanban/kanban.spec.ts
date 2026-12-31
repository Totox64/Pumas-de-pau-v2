import { BreakpointObserver } from '@angular/cdk/layout';
import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';
import type { KanbanBoardResponse } from '@pumas/shared-contracts';
import { AuthService } from '../../core/auth/auth.service';
import { Kanban } from './kanban';
import { CAMILLE, HUGO, board, ticket } from './testing';

function setup(options: { compact?: boolean } = {}) {
  TestBed.configureTestingModule({
    imports: [Kanban],
    providers: [
      provideHttpClient(),
      provideHttpClientTesting(),
      provideNoopAnimations(),
      provideRouter([]),
      {
        provide: AuthService,
        useValue: { currentUser: signal({ id: CAMILLE.userId }) },
      },
      {
        provide: BreakpointObserver,
        useValue: {
          observe: () =>
            of({ matches: options.compact ?? false, breakpoints: {} }),
        },
      },
    ],
  });
  const fixture = TestBed.createComponent(Kanban);
  fixture.detectChanges();
  const el = fixture.nativeElement as HTMLElement;
  const http = TestBed.inject(HttpTestingController);
  const flush = (response: KanbanBoardResponse = board()) => {
    http.expectOne('/api/kanban').flush(response);
    fixture.detectChanges();
  };
  const text = (node: Element | null | undefined) =>
    node?.textContent?.replace(/\s+/g, ' ').trim();
  const column = (status: string) =>
    el.querySelector<HTMLElement>(`[data-column="${status}"]`);
  const titles = (status: string) =>
    [...(column(status)?.querySelectorAll('.kanban-card__title') ?? [])].map(
      (n) => text(n),
    );
  return { fixture, el, http, flush, text, column, titles };
}

const TICKETS = [
  ticket({
    id: 't1',
    title: 'Préparer l’assemblée',
    assignees: [CAMILLE, HUGO],
    commentCount: 2,
    fileCount: 1,
  }),
  ticket({ id: 't2', title: 'Commander les balles' }),
  ticket({
    id: 't3',
    title: 'Remplacer le filet',
    status: 'doing',
    assignees: [HUGO],
  }),
];

describe('Kanban', () => {
  it('montre quatre colonnes dans l’ordre, avec leurs tickets et leur nombre', () => {
    const { el, flush, text, titles } = setup();
    flush(board({ tickets: TICKETS }));
    expect(
      [...el.querySelectorAll('.kanban__column-label')].map((n) => text(n)),
    ).toEqual(['À faire', 'En cours', 'Terminé', 'Bloqué']);
    expect(
      [...el.querySelectorAll('.kanban__column-count')].map((n) => text(n)),
    ).toEqual(['2', '1', '0', '0']);
    expect(titles('todo')).toEqual([
      'Préparer l’assemblée',
      'Commander les balles',
    ]);
    expect(titles('doing')).toEqual(['Remplacer le filet']);
  });

  it('garde une colonne vide affichée, avec « Aucun ticket. »', () => {
    const { flush, text, column } = setup();
    flush(board({ tickets: TICKETS }));
    expect(text(column('done'))).toContain('Aucun ticket.');
    expect(text(column('blocked'))).toContain('Aucun ticket.');
    expect(text(column('todo'))).not.toContain('Aucun ticket.');
  });

  it('marque « Vous », nomme les autres assignés et compte commentaires et fichiers', () => {
    const { el, flush, text } = setup();
    flush(board({ tickets: TICKETS }));
    const cards = [...el.querySelectorAll('app-kanban-card')];
    expect(text(cards[0].querySelector('.kanban-card__you'))).toBe('Vous');
    expect(text(cards[0].querySelector('.kanban-card__who'))).toBe(
      'Vous Hugo L.',
    );
    expect(text(cards[0].querySelector('.kanban-card__comments'))).toBe(
      'chat_bubble_outline 2 commentaires',
    );
    expect(text(cards[0].querySelector('.kanban-card__files'))).toBe(
      'attach_file 1 fichier',
    );
    expect(text(cards[1].querySelector('.kanban-card__who'))).toBe(
      'Non assigné',
    );
    expect(cards[1].querySelector('.kanban-card__comments')).toBeNull();
    expect(cards[1].querySelector('.kanban-card__files')).toBeNull();
    expect(cards[2].querySelector('.kanban-card__you')).toBeNull();
  });

  it('en compact, montre une colonne à la fois par quatre onglets comptés', () => {
    const { fixture, el, flush, text, titles, column } = setup({
      compact: true,
    });
    flush(board({ tickets: TICKETS }));
    const tabs = [...el.querySelectorAll<HTMLButtonElement>('[role="tab"]')];
    expect(tabs.map((t) => text(t))).toEqual([
      'À faire 2',
      'En cours 1',
      'Terminé 0',
      'Bloqué 0',
    ]);
    expect(el.querySelectorAll('[data-column]')).toHaveLength(1);
    expect(titles('todo')).toHaveLength(2);
    tabs[1].click();
    fixture.detectChanges();
    expect(column('todo')).toBeNull();
    expect(titles('doing')).toEqual(['Remplacer le filet']);
  });

  it.each([
    [0, 'normal', '0 Mo utilisés sur 1 Go', null],
    [118_000_000, 'normal', '118 Mo utilisés sur 1 Go', null],
    [850_000_000, 'alert', '850 Mo utilisés sur 1 Go', 'warning'],
    [1_000_000_000, 'full', '1 Go utilisés sur 1 Go', 'warning'],
  ])(
    'barre de stockage dans l’en-tête : %i octets, palier %s',
    (usedBytes, level, values, icon) => {
      const { el, flush, text } = setup();
      flush(board({ storage: { usedBytes, limitBytes: 1_000_000_000 } }));
      const meter = el.querySelector('.page__actions app-storage-meter');
      expect(meter?.getAttribute('data-level')).toBe(level);
      expect(text(meter?.querySelector('.storage-meter__text > span'))).toBe(
        values,
      );
      expect(text(meter?.querySelector('mat-icon'))).toBe(icon ?? undefined);
      expect(
        meter?.querySelector('[role="meter"]')?.getAttribute('aria-label'),
      ).toBe('Stockage des fichiers joints');
    },
  );

  it('annonce le chargement', () => {
    const { el, http } = setup();
    expect(
      el.querySelector('[role="status"]')?.getAttribute('aria-label'),
    ).toBe('Chargement du Kanban');
    http.expectOne('/api/kanban');
  });

  it('en erreur : message, « Réessayer », ni barre ni tableau', () => {
    const { fixture, el, http, flush, text, titles } = setup();
    http
      .expectOne('/api/kanban')
      .flush(null, { status: 500, statusText: 'Server Error' });
    fixture.detectChanges();
    expect(text(el.querySelector('[role="alert"]'))).toContain(
      'Le Kanban est indisponible pour le moment.',
    );
    expect(el.querySelector('app-storage-meter')).toBeNull();
    expect(el.querySelector('[data-column]')).toBeNull();
    const retry = [...el.querySelectorAll('button')].find(
      (b) => text(b) === 'Réessayer',
    );
    retry?.click();
    fixture.detectChanges();
    flush(board({ tickets: TICKETS }));
    expect(el.querySelector('[role="alert"]')).toBeNull();
    expect(titles('doing')).toEqual(['Remplacer le filet']);
  });
});
