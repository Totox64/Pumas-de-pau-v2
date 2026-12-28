import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { provideHttpClient } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { of } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  plannedInvitation,
  type EventAttendanceSummaryDto,
  type EventDto,
  type MatchOfficialsSummaryDto,
} from '@pumas/shared-contracts';
import { GENERIC_FAILURE } from '../../shared/dialog/confirm-dialog';
import { SnackService } from '../../shared/snack-bar/snack.service';
import { EventDetailReplies } from './event-detail-replies';
import { eventReplies } from './event-replies';

const EVENT: EventDto = {
  id: 'e1',
  teamId: 't2',
  type: 'match',
  title: 'Pumas – Anglet',
  startsAt: '2026-11-28T14:00',
  endsAt: '2026-11-28T16:00',
  meetingAt: null,
  location: null,
  notes: null,
  isPrivate: false,
  seriesId: null,
  invitation: plannedInvitation('2026-11-28T14:00'),
  createdAt: '',
  updatedAt: '',
  officials: {
    arbitre: { count: 1, minLevel: 1 },
    scoreur: { count: 1, minLevel: 1 },
  },
  locked: false,
  lockedAt: null,
  officialsValidatedAt: null,
  officialsOpening: { leadDays: 0, openAt: null, openedAt: null },
};

const ATTENDANCE: EventAttendanceSummaryDto = {
  tab: true,
  answers: [
    { userId: 'me', childFirstName: null, status: 'absent', canAnswer: true },
  ],
  hasStatuses: false,
};

const none = { count: 0, minLevel: null };
const OFFICIALS = {
  requirement: { arbitre: none, scoreur: none },
  locked: false,
  lockedAt: null,
  validated: true,
  opened: true,
  opening: null,
  staffing: 'insufficient',
  counts: {
    arbitre: { present: 0, retained: 0 },
    scoreur: { present: 0, retained: 0 },
  },
  mine: {
    eligiblePosts: ['arbitre', 'scoreur'],
    response: null,
    retained: false,
    canRespond: true,
  },
} as MatchOfficialsSummaryDto;

const MINE = OFFICIALS.mine as NonNullable<MatchOfficialsSummaryDto['mine']>;

const snack = { show: vi.fn().mockReturnValue(of()) };

function setup() {
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    imports: [EventDetailReplies],
    providers: [
      provideHttpClient(),
      provideHttpClientTesting(),
      provideNoopAnimations(),
      { provide: SnackService, useValue: snack },
    ],
  });
  const fixture = TestBed.createComponent(EventDetailReplies);
  fixture.componentRef.setInput('event', EVENT);
  fixture.componentRef.setInput(
    'replies',
    eventReplies(ATTENDANCE, OFFICIALS, 'match'),
  );
  const c = fixture.componentInstance;
  const out = {
    changed: 0,
    stale: 0,
    attendance: [] as unknown[],
    officials: [] as unknown[],
    reloaded: [] as unknown[],
  };
  c.changed.subscribe(() => out.changed++);
  c.stale.subscribe(() => out.stale++);
  c.attendanceChange.subscribe((v) => out.attendance.push(v));
  c.officialsChange.subscribe((v) => out.officials.push(v));
  c.reloaded.subscribe((v) => out.reloaded.push(v));
  const http = TestBed.inject(HttpTestingController);
  const el = fixture.nativeElement as HTMLElement;
  fixture.detectChanges();
  const click = (block: string, id: string) => {
    el.querySelector<HTMLElement>(
      `[data-testid="${block}"] [data-testid="choice-${id}"]`,
    )!.click();
    fixture.detectChanges();
  };
  return { fixture, http, el, out, click };
}

const refuse = (
  http: HttpTestingController,
  url: string,
  code: string,
  status: number,
) =>
  http
    .expectOne(url)
    .flush({ error: { code, message: '' } }, { status, statusText: 'Error' });

const text = (node: Element | null) =>
  node?.textContent?.replace(/\s+/g, ' ').trim() ?? '';

beforeEach(() => snack.show.mockClear());

describe('EventDetailReplies', () => {
  it('une carte par type de réponse, présence puis officiat', () => {
    const { el } = setup();
    const att = el.querySelector('[data-testid="card-attendance"]') as Element;
    const off = el.querySelector('[data-testid="card-officials"]') as Element;
    expect(att.compareDocumentPosition(off)).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    );
    expect(text(att.querySelector('h3'))).toBe('Ma présence');
    expect(text(off.querySelector('h3'))).toBe('Mon officiat');
    // Open replies: buttons, no read-only badge.
    expect(el.querySelector('app-attendance-status')).toBeNull();
    expect(el.querySelector('app-official-status')).toBeNull();
  });

  it('réponse fermée : badge complet sur la carte', () => {
    const { el, fixture } = setup();
    fixture.componentRef.setInput(
      'replies',
      eventReplies(
        {
          ...ATTENDANCE,
          answers: [{ ...ATTENDANCE.answers[0], canAnswer: false }],
        },
        {
          ...OFFICIALS,
          locked: true,
          mine: {
            ...MINE,
            canRespond: false,
            retained: true,
            response: { response: 'present', post: 'arbitre' },
          },
        },
        'match',
      ),
    );
    fixture.detectChanges();
    expect(
      text(
        el.querySelector(
          '[data-testid="card-attendance"] app-attendance-status .status__label',
        ),
      ),
    ).toBe('Absent');
    expect(
      text(
        el.querySelector(
          '[data-testid="card-officials"] app-official-status .status__label',
        ),
      ),
    ).toBe('Retenu · Arbitre');
    expect(el.querySelector('.status__sr')).toBeNull();
    expect(el.querySelector('button')).toBeNull();
  });

  it('répondre présent envoie la réponse de présence et remonte l’état', () => {
    const { http, click, out, fixture } = setup();
    click('reply-attendance-me', 'present');
    const req = http.expectOne('/api/events/e1/presences/reponse');
    expect(req.request.method).toBe('PUT');
    expect(req.request.body).toEqual({ userId: 'me', status: 'present' });
    const body = { attendance: {}, summary: ATTENDANCE };
    req.flush(body);
    fixture.detectChanges();
    expect(out.changed).toBe(1);
    expect(out.attendance).toEqual([body]);
  });

  it('« Présent · Scoreur » envoie le poste en un clic', () => {
    const { http, click, out } = setup();
    click('reply-officials', 'present:scoreur');
    const req = http.expectOne('/api/events/e1/officiels/reponse');
    expect(req.request.method).toBe('PUT');
    expect(req.request.body).toEqual({ response: 'present', post: 'scoreur' });
    req.flush({ officials: OFFICIALS });
    expect(out.changed).toBe(1);
    expect(out.officials).toEqual([OFFICIALS]);
  });

  it('changed part dès l’envoi : une fermeture avant la réponse rafraîchit quand même la liste', () => {
    const { http, click, out } = setup();
    click('reply-attendance-me', 'present');
    expect(out.changed).toBe(1);
    http.expectOne('/api/events/e1/presences/reponse');
  });

  it('pendant un envoi, tous les blocs sont désactivés', () => {
    const { http, click, el } = setup();
    click('reply-attendance-me', 'present');
    const buttons = Array.from(el.querySelectorAll('button'));
    expect(buttons.length).toBeGreaterThan(2);
    expect(
      buttons.every((b) => b.getAttribute('aria-disabled') === 'true'),
    ).toBe(true);
    http.expectOne('/api/events/e1/presences/reponse');
  });

  it('officiel présent sur un poste devenu non éligible : sa réponse reste visible à côté des boutons', () => {
    const { el, fixture } = setup();
    fixture.componentRef.setInput(
      'replies',
      eventReplies(
        null,
        {
          ...OFFICIALS,
          mine: {
            ...MINE,
            eligiblePosts: ['arbitre'],
            response: { response: 'present', post: 'scoreur' },
          },
        },
        'match',
      ),
    );
    fixture.detectChanges();
    const card = el.querySelector('[data-testid="card-officials"]') as Element;
    expect(text(card.querySelector('app-official-status .status__label'))).toBe(
      'Présent · Scoreur',
    );
    expect(card.querySelectorAll('button').length).toBe(2);
  });

  it('pendant l’envoi, le bouton visé porte l’état d’envoi', () => {
    const { http, click, el } = setup();
    click('reply-attendance-me', 'present');
    expect(
      el.querySelector(
        '[data-testid="reply-attendance-me"] [data-testid="choice-present"]',
      )?.classList,
    ).toContain('reply__choice--busy');
    http.expectOne('/api/events/e1/presences/reponse');
  });

  it('réponse enregistrée : la zone de statut annonce la phrase complète, le bouton cliqué reste en place et garde le focus', () => {
    const { http, el, fixture } = setup();
    const status = el.querySelector(
      '[data-testid="replies-status"]',
    ) as Element;
    expect(status.getAttribute('role')).toBe('status');
    expect(text(status)).toBe('');
    const present = el.querySelector<HTMLElement>(
      '[data-testid="reply-attendance-me"] [data-testid="choice-present"]',
    )!;
    present.focus();
    present.click();
    fixture.detectChanges();
    const saved: EventAttendanceSummaryDto = {
      ...ATTENDANCE,
      answers: [{ ...ATTENDANCE.answers[0], status: 'present' }],
    };
    http
      .expectOne('/api/events/e1/presences/reponse')
      .flush({ attendance: {}, summary: saved });
    fixture.componentRef.setInput(
      'replies',
      eventReplies(saved, OFFICIALS, 'match'),
    );
    fixture.detectChanges();
    expect(text(status)).toBe('Ma présence : présent enregistré');
    expect(present.isConnected).toBe(true);
    expect(present.classList).toContain('reply__choice--on');
    expect(document.activeElement).toBe(present);
  });

  it('officiat enregistré : annonce avec le poste', () => {
    const { http, click, el, fixture } = setup();
    click('reply-officials', 'present:scoreur');
    http
      .expectOne('/api/events/e1/officiels/reponse')
      .flush({ officials: OFFICIALS });
    fixture.detectChanges();
    expect(text(el.querySelector('[data-testid="replies-status"]'))).toBe(
      'Mon officiat : présent · scoreur enregistré',
    );
  });

  it('un nouvel envoi vide l’annonce précédente', () => {
    const { http, click, el, fixture } = setup();
    click('reply-attendance-me', 'present');
    http
      .expectOne('/api/events/e1/presences/reponse')
      .flush({ attendance: {}, summary: ATTENDANCE });
    fixture.detectChanges();
    click('reply-officials', 'absent');
    expect(text(el.querySelector('[data-testid="replies-status"]'))).toBe('');
    http.expectOne('/api/events/e1/officiels/reponse');
  });

  it('refus : le focus passe sur le bandeau', () => {
    const { http, click, el, fixture } = setup();
    click('reply-attendance-me', 'present');
    refuse(http, '/api/events/e1/presences/reponse', 'EVENT_STARTED', 409);
    fixture.detectChanges();
    const banner = el.querySelector('[data-testid="replies-banner"]');
    expect(banner?.getAttribute('tabindex')).toBe('-1');
    expect(document.activeElement).toBe(banner);
    http.expectOne('/api/events/e1');
  });

  it('cliquer la réponse courante n’envoie rien', () => {
    const { http, click } = setup();
    click('reply-attendance-me', 'absent');
    http.expectNone('/api/events/e1/presences/reponse');
  });

  it('évènement commencé : bannière en tête et relecture de l’évènement', () => {
    const { http, click, el, out, fixture } = setup();
    click('reply-attendance-me', 'present');
    refuse(http, '/api/events/e1/presences/reponse', 'EVENT_STARTED', 409);
    fixture.detectChanges();
    const banner = el.querySelector('[data-testid="replies-banner"]')!;
    expect(banner.getAttribute('role')).toBe('alert');
    expect(text(banner)).toContain('L’évènement a commencé');
    expect(text(banner)).toContain('EVENT_STARTED · 409');
    const first = el.querySelector('[data-testid^="reply-"]')!;
    expect(
      banner.compareDocumentPosition(first) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    const item = { event: EVENT, editable: false, officials: null };
    http.expectOne('/api/events/e1').flush(item);
    expect(out.reloaded).toEqual([item]);
    expect(out.changed).toBe(1);
  });

  it('liste arrêtée entre-temps : bannière officiels et relecture', () => {
    const { http, click, el, out, fixture } = setup();
    click('reply-officials', 'absent');
    refuse(http, '/api/events/e1/officiels/reponse', 'MATCH_LOCKED', 409);
    fixture.detectChanges();
    const banner = text(el.querySelector('[data-testid="replies-banner"]'));
    expect(banner).toContain('La liste vient d’être arrêtée');
    expect(banner).toContain('Votre réponse n’a pas été enregistrée.');
    expect(banner).toContain('MATCH_LOCKED · 409');
    http.expectOne('/api/events/e1').flush({ event: EVENT });
    expect(out.reloaded.length).toBe(1);
  });

  it('réponses pas encore ouvertes : bannière et relecture', () => {
    const { http, click, el, out, fixture } = setup();
    click('reply-officials', 'absent');
    refuse(http, '/api/events/e1/officiels/reponse', 'OFFICIALS_NOT_OPEN', 409);
    fixture.detectChanges();
    const banner = text(el.querySelector('[data-testid="replies-banner"]'));
    expect(banner).toContain(
      'Les réponses ne sont pas encore ouvertes pour ce match.',
    );
    expect(banner).toContain('OFFICIALS_NOT_OPEN · 409');
    http.expectOne('/api/events/e1').flush({ event: EVENT });
    expect(out.reloaded.length).toBe(1);
  });

  it('relecture en échec : snack, sans bannière de rechargement menteuse', () => {
    const { http, click, out, el, fixture } = setup();
    click('reply-officials', 'absent');
    refuse(http, '/api/events/e1/officiels/reponse', 'MATCH_LOCKED', 409);
    refuse(http, '/api/events/e1', 'BOOM', 500);
    fixture.detectChanges();
    expect(out.reloaded).toEqual([]);
    expect(el.querySelector('[data-testid="replies-banner"]')).toBeNull();
    expect(snack.show).toHaveBeenCalledWith(
      expect.objectContaining({ kind: 'error', message: GENERIC_FAILURE }),
    );
  });

  it('pendant la relecture après un refus, les blocs restent désactivés', () => {
    const { http, click, el, fixture } = setup();
    const disabled = () =>
      Array.from(el.querySelectorAll('button')).every(
        (b) => b.getAttribute('aria-disabled') === 'true',
      );
    click('reply-attendance-me', 'present');
    refuse(http, '/api/events/e1/presences/reponse', 'EVENT_STARTED', 409);
    fixture.detectChanges();
    expect(disabled()).toBe(true);
    http.expectOne('/api/events/e1').flush({ event: EVENT });
    fixture.detectChanges();
    expect(
      Array.from(el.querySelectorAll('button')).every(
        (b) => !b.hasAttribute('aria-disabled'),
      ),
    ).toBe(true);
  });

  it('relecture : évènement disparu : stale', () => {
    const { http, click, out } = setup();
    click('reply-attendance-me', 'present');
    refuse(http, '/api/events/e1/presences/reponse', 'EVENT_STARTED', 409);
    refuse(http, '/api/events/e1', 'EVENT_NOT_FOUND', 404);
    expect(out.stale).toBe(1);
  });

  it('évènement disparu : stale', () => {
    const { http, click, out } = setup();
    click('reply-attendance-me', 'present');
    refuse(http, '/api/events/e1/presences/reponse', 'EVENT_NOT_FOUND', 404);
    expect(out.stale).toBe(1);
  });

  it('erreur inconnue : snack, pas de bannière', () => {
    const { http, click, el, fixture } = setup();
    click('reply-attendance-me', 'present');
    refuse(http, '/api/events/e1/presences/reponse', 'BOOM', 500);
    fixture.detectChanges();
    expect(snack.show).toHaveBeenCalledWith(
      expect.objectContaining({ kind: 'error', message: GENERIC_FAILURE }),
    );
    expect(el.querySelector('[data-testid="replies-banner"]')).toBeNull();
    expect(text(el.querySelector('[data-testid="replies-status"]'))).toBe('');
  });

  it('sans carte : aucune carte ni marge', () => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [EventDetailReplies],
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    const fixture = TestBed.createComponent(EventDetailReplies);
    fixture.componentRef.setInput('event', EVENT);
    fixture.componentRef.setInput('replies', []);
    fixture.detectChanges();
    const host = fixture.nativeElement as HTMLElement;
    expect(host.querySelector('app-reply-block')).toBeNull();
    expect(host.classList).not.toContain('replies--filled');
  });
});
