import { BreakpointObserver } from '@angular/cdk/layout';
import { OverlayContainer } from '@angular/cdk/overlay';
import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { MatDialog } from '@angular/material/dialog';
import {
  ActivatedRoute,
  Router,
  convertToParamMap,
  provideRouter,
} from '@angular/router';
import { BehaviorSubject, Subject, of } from 'rxjs';
import { vi } from 'vitest';
import type { KanbanBoardResponse } from '@pumas/shared-contracts';
import { AuthService } from '../../core/auth/auth.service';
import { dialogRef, type OpenDialog } from '../../shared/dialog/testing';
import { snackButton } from '../../shared/snack-bar/testing';
import { Kanban } from './kanban';
import type { KanbanFormDialogData } from './kanban-form-dialog';
import type { KanbanTicketDialogData } from './kanban-ticket-dialog';
import { CAMILLE, HUGO, INES, board, detail, ticket } from './testing';

function setup(options: { compact?: boolean; query?: object } = {}) {
  const query = new BehaviorSubject(
    convertToParamMap({ ...(options.query ?? {}) }),
  );
  TestBed.configureTestingModule({
    imports: [Kanban],
    providers: [
      provideHttpClient(),
      provideHttpClientTesting(),
      provideNoopAnimations(),
      provideRouter([]),
      { provide: ActivatedRoute, useValue: { queryParamMap: query } },
      {
        provide: AuthService,
        useValue: { currentUser: signal({ id: CAMILLE.userId }) },
      },
      {
        provide: BreakpointObserver,
        useValue: {
          observe: () =>
            of({ matches: options.compact ?? false, breakpoints: {} }),
          isMatched: () => options.compact ?? false,
        },
      },
    ],
  });
  const navigate = vi
    .spyOn(TestBed.inject(Router), 'navigate')
    .mockResolvedValue(true);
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
  const settle = async () => {
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  };
  const overlay = () => TestBed.inject(OverlayContainer).getContainerElement();
  const openFilter = async () => {
    el.querySelector<HTMLElement>('.kanban__filter mat-select')?.click();
    await settle();
  };
  const optionList = () => [
    ...overlay().querySelectorAll<HTMLElement>('mat-option'),
  ];
  const pick = async (label: string) => {
    await openFilter();
    optionList()
      .find((o) => text(o) === label)
      ?.click();
    await settle();
  };
  const selected = () => text(el.querySelector('.kanban__filter mat-select'));
  return {
    fixture,
    el,
    query,
    navigate,
    http,
    flush,
    text,
    column,
    titles,
    overlay,
    openFilter,
    optionList,
    pick,
    selected,
    settle,
  };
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

  describe('filtre par personne', () => {
    const counts = (el: HTMLElement) =>
      [...el.querySelectorAll('.kanban__column-count')].map((n) =>
        n.textContent?.trim(),
      );

    it('choisit « Tous » à l’ouverture et propose les choix dans l’ordre, avec un filet', async () => {
      const { flush, selected, openFilter, optionList, overlay, text, settle } =
        setup();
      flush(board({ tickets: TICKETS, members: [INES, HUGO, CAMILLE] }));
      await settle();
      expect(selected()).toBe('Tous');
      await openFilter();
      expect(optionList().map((o) => text(o))).toEqual([
        'Tous',
        'Non assigné',
        'Moi',
        'Hugo Lasserre',
        'Inès Moulia',
      ]);
      const panel = [
        ...overlay().querySelectorAll('mat-option, mat-divider'),
      ].map((n) => n.tagName);
      expect(panel.indexOf('MAT-DIVIDER')).toBe(3);
    });

    it('« Moi » : mes tickets seuls, comptés, colonnes vides affichées', async () => {
      const { el, flush, pick, titles, column, text } = setup();
      flush(board({ tickets: TICKETS }));
      await pick('Moi');
      expect(titles('todo')).toEqual(['Préparer l’assemblée']);
      expect(titles('doing')).toEqual([]);
      expect(text(column('doing'))).toContain('Aucun ticket.');
      expect(counts(el)).toEqual(['1', '0', '0', '0']);
    });

    it('un autre membre : ses tickets, partagés compris', async () => {
      const { el, flush, pick, titles } = setup();
      flush(board({ tickets: TICKETS }));
      await pick('Hugo Lasserre');
      expect(titles('todo')).toEqual(['Préparer l’assemblée']);
      expect(titles('doing')).toEqual(['Remplacer le filet']);
      expect(counts(el)).toEqual(['1', '1', '0', '0']);
    });

    it('« Non assigné » : les tickets sans personne, puis « Tous » les rend tous', async () => {
      const { flush, pick, titles } = setup();
      flush(board({ tickets: TICKETS }));
      await pick('Non assigné');
      expect(titles('todo')).toEqual(['Commander les balles']);
      expect(titles('doing')).toEqual([]);
      await pick('Tous');
      expect(titles('todo')).toHaveLength(2);
      expect(titles('doing')).toHaveLength(1);
    });

    it('filtre les compteurs des onglets en compact', async () => {
      const { el, flush, pick, text } = setup({ compact: true });
      flush(board({ tickets: TICKETS }));
      await pick('Hugo Lasserre');
      expect(
        [...el.querySelectorAll('[role="tab"]')].map((t) => text(t)),
      ).toEqual(['À faire 1', 'En cours 1', 'Terminé 0', 'Bloqué 0']);
    });

    it('ne change pas la barre de stockage', async () => {
      const { el, flush, pick, text } = setup();
      flush(
        board({
          tickets: TICKETS,
          storage: { usedBytes: 118_000_000, limitBytes: 1_000_000_000 },
        }),
      );
      await pick('Non assigné');
      expect(text(el.querySelector('.storage-meter__text > span'))).toBe(
        '118 Mo utilisés sur 1 Go',
      );
    });

    it('revient à « Tous » quand la personne choisie a quitté le bureau', async () => {
      const { fixture, flush, pick, selected, titles, settle } = setup();
      flush(board({ tickets: TICKETS }));
      await pick('Hugo Lasserre');
      (fixture.componentInstance as unknown as { load(): void }).load();
      flush(board({ tickets: TICKETS, members: [CAMILLE, INES] }));
      await settle();
      expect(selected()).toBe('Tous');
      expect(titles('todo')).toHaveLength(2);
    });

    it('en erreur, le sélecteur est absent', () => {
      const { fixture, el, http } = setup();
      http
        .expectOne('/api/kanban')
        .flush(null, { status: 500, statusText: 'Server Error' });
      fixture.detectChanges();
      expect(el.querySelector('.kanban__filter')).toBeNull();
    });
  });

  describe('nouveau ticket', () => {
    const snack = () =>
      document.querySelector('mat-snack-bar-container')?.textContent ?? '';

    function creating(result: unknown, options: { compact?: boolean } = {}) {
      const context = setup(options);
      const open = vi
        .fn<OpenDialog<KanbanFormDialogData>>()
        .mockReturnValue(dialogRef(result));
      vi.spyOn(TestBed.inject(MatDialog), 'open').mockImplementation(
        open as unknown as MatDialog['open'],
      );
      const create = () => {
        context.el
          .querySelector<HTMLButtonElement>('.page__actions .kanban__new')
          ?.click();
        context.fixture.detectChanges();
      };
      return { ...context, open, create };
    }

    it('ouvre le formulaire avec les membres du bureau', () => {
      const { flush, create, open } = creating(undefined);
      flush();
      create();
      const config = open.mock.calls[0][1];
      expect(config.data).toEqual({
        ticket: null,
        members: [CAMILLE, HUGO, INES],
        selfId: 'ca',
      });
      expect(config).toMatchObject({ width: '560px' });
    });

    it('l’ouvre en plein écran en compact', () => {
      const { flush, create, open } = creating(undefined, { compact: true });
      flush();
      create();
      expect(open.mock.calls[0][1]).toMatchObject({ height: '100dvh' });
    });

    it('sans création, ne recharge rien', () => {
      const { flush, create, http } = creating(undefined);
      flush();
      create();
      http.expectNone('/api/kanban');
    });

    it('après création : tableau rechargé, « Ticket créé. » avec « Ouvrir »', async () => {
      const { flush, create, settle, titles } = creating(
        detail({ id: 't9', title: 'Neuf' }),
      );
      const navigate = vi
        .spyOn(TestBed.inject(Router), 'navigateByUrl')
        .mockResolvedValue(true);
      flush();
      create();
      flush(board({ tickets: [ticket({ id: 't9', title: 'Neuf' })] }));
      await settle();
      expect(titles('todo')).toEqual(['Neuf']);
      expect(snack()).toContain('Ticket créé.');
      (await snackButton('Ouvrir')).click();
      expect(navigate).toHaveBeenCalledWith('/bureau-admin/kanban?ticket=t9');
    });

    it('en compact, montre ensuite l’onglet « À faire »', () => {
      const { fixture, el, flush, create, column } = creating(
        detail({ id: 't9' }),
        { compact: true },
      );
      flush();
      el.querySelectorAll<HTMLButtonElement>('[role="tab"]')[1].click();
      fixture.detectChanges();
      create();
      flush();
      expect(column('todo')).not.toBeNull();
    });

    it('le dit quand le filtre masque le ticket créé', async () => {
      const { flush, create, pick, settle } = creating(detail({ id: 't9' }));
      flush();
      await pick('Moi');
      create();
      flush();
      await settle();
      expect(snack()).toContain('Ticket créé, masqué par le filtre.');
    });

    it('attend le tableau chargé, et disparaît en erreur', () => {
      const { fixture, el, http } = setup();
      const button = () =>
        el.querySelector<HTMLButtonElement>('.page__actions .kanban__new');
      expect(button()?.disabled).toBe(true);
      http
        .expectOne('/api/kanban')
        .flush(null, { status: 500, statusText: 'Server Error' });
      fixture.detectChanges();
      expect(button()).toBeNull();
    });
  });

  describe('ticket ouvert', () => {
    const ID = '11111111-1111-4111-8111-111111111111';
    const URL = `/api/kanban/tickets/${ID}`;
    const snack = () =>
      document.querySelector('mat-snack-bar-container')?.textContent ?? '';
    const linked = detail({
      id: ID,
      title: 'Lié',
      assignees: [CAMILLE],
    });

    function opening(options: { query?: object; compact?: boolean } = {}) {
      const context = setup(options);
      const closed = new Subject<void>();
      const open = vi
        .fn<OpenDialog<KanbanTicketDialogData>>()
        .mockReturnValue({ afterClosed: () => closed } as never);
      vi.spyOn(TestBed.inject(MatDialog), 'open').mockImplementation(
        open as unknown as MatDialog['open'],
      );
      const link = (id: string) =>
        context.query.next(convertToParamMap({ ticket: id }));
      const close = () => closed.next();
      return { ...context, open, link, close };
    }

    it('un clic sur une carte mène à son lien', () => {
      const { el, flush } = opening();
      const navigate = vi
        .spyOn(TestBed.inject(Router), 'navigateByUrl')
        .mockResolvedValue(true);
      flush(board({ tickets: [ticket({ id: ID })] }));
      el.querySelector<HTMLButtonElement>('.kanban-card__title')?.click();
      expect(navigate).toHaveBeenCalledWith(
        `/bureau-admin/kanban?ticket=${ID}`,
      );
    });

    it('le lien ouvre ce ticket, même masqué par le filtre, et quitte l’adresse', async () => {
      const { flush, http, open, link, navigate, pick } = opening();
      flush(board({ tickets: [ticket({ id: ID })] }));
      await pick('Non assigné');
      link(ID);
      http.expectOne(URL).flush({ ticket: linked });
      expect(open.mock.calls[0][1].data.ticket).toEqual(linked);
      expect(open.mock.calls[0][1].data.selfId).toBe('ca');
      expect(open.mock.calls[0][1].data.members()).toEqual([
        CAMILLE,
        HUGO,
        INES,
      ]);
      expect(open.mock.calls[0][1]).toMatchObject({ width: '720px' });
      expect(navigate).toHaveBeenCalledWith([], {
        queryParams: {},
        replaceUrl: true,
      });
    });

    it('lien suivi à l’arrivée sur la page, en plein écran en compact', () => {
      const { http, open } = (() => {
        const context = setup({ query: { ticket: ID }, compact: true });
        const open = vi
          .spyOn(TestBed.inject(MatDialog), 'open')
          .mockReturnValue(dialogRef(undefined) as never);
        return { ...context, open };
      })();
      http.expectOne(URL).flush({ ticket: linked });
      expect(open.mock.calls[0][1]).toMatchObject({ height: '100dvh' });
      http.match('/api/kanban');
    });

    it.each(['abc', ''])(
      'identifiant « %s » invalide : « Ce ticket n’existe plus. », sans appel',
      async (id) => {
        const { flush, http, open, link, settle } = opening();
        flush();
        link(id);
        await settle();
        expect(snack()).toContain('Ce ticket n’existe plus.');
        http.expectNone((r) => r.url.includes('/tickets/'));
        expect(open).not.toHaveBeenCalled();
      },
    );

    it('ticket absent : le dit et recharge le tableau', async () => {
      const { flush, http, open, link, settle } = opening();
      flush();
      link(ID);
      http
        .expectOne(URL)
        .flush(
          { error: { code: 'KANBAN_TICKET_NOT_FOUND', message: 'x' } },
          { status: 404, statusText: 'Not Found' },
        );
      await settle();
      expect(snack()).toContain('Ce ticket n’existe plus.');
      expect(open).not.toHaveBeenCalled();
      flush();
    });

    it('recharge tableau et barre à la fermeture', () => {
      const { el, flush, http, link, close, text } = opening();
      flush(board({ tickets: [ticket({ id: ID })] }));
      link(ID);
      http.expectOne(URL).flush({ ticket: linked });
      http.expectNone('/api/kanban');
      close();
      flush(
        board({
          storage: { usedBytes: 5_000_000, limitBytes: 1_000_000_000 },
        }),
      );
      expect(text(el.querySelector('.storage-meter__text > span'))).toBe(
        '5 Mo utilisés sur 1 Go',
      );
    });

    it('rend le focus à la carte, déplacée de colonne entre-temps', async () => {
      const { el, flush, http, link, close, settle } = opening();
      flush(board({ tickets: [ticket({ id: ID })] }));
      link(ID);
      http.expectOne(URL).flush({ ticket: linked });
      el.querySelector<HTMLElement>('.kanban-card__title')?.focus();
      close();
      flush(board({ tickets: [ticket({ id: ID, status: 'doing' })] }));
      await settle();
      expect(document.activeElement).toBe(
        el.querySelector('[data-column="doing"] .kanban-card__title'),
      );
    });

    it('ticket désassigné qui quitte le tableau filtré : focus au sélecteur', async () => {
      const { el, flush, http, link, close, pick, titles, settle } = opening();
      flush(board({ tickets: [ticket({ id: ID, assignees: [CAMILLE] })] }));
      await pick('Moi');
      link(ID);
      http.expectOne(URL).flush({ ticket: linked });
      el.querySelector<HTMLElement>('.kanban-card__title')?.focus();
      close();
      flush(board({ tickets: [ticket({ id: ID })] }));
      await settle();
      expect(titles('todo')).toEqual([]);
      expect(document.activeElement).toBe(
        el.querySelector('.kanban__filter mat-select'),
      );
    });
  });
});
