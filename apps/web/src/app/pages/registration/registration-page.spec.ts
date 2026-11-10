import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import type {
  PublicRegistrationDto,
  PublicRegistrationFormDto,
} from '@pumas/shared-contracts';
import { Subject, of, throwError } from 'rxjs';
import { RegistrationApi } from '../../core/api/registration-api';
import { DEFAULT_SITE_DATA, SITE_DATA } from '../../shared/site-data';
import { RegistrationPage } from './registration-page';

const CLUB_TITLES = [
  'Avant de vous inscrire',
  'Documents à télécharger',
  'Après le paiement',
  'Une question ?',
];

const FORM_A: PublicRegistrationFormDto = {
  slug: 'saison',
  title: 'Inscription Pumas de Pau saison 2026-2027',
  url: 'https://www.helloasso.com/associations/pumas/adhesions/saison',
  widgetUrl: 'https://www.helloasso.com/associations/pumas/widget-a',
  salesEndAt: '2027-01-31T22:00:00Z',
};
const FORM_B: PublicRegistrationFormDto = {
  slug: 'stage',
  title: 'Stage de printemps',
  url: 'https://www.helloasso.com/associations/pumas/evenements/stage',
  widgetUrl: 'https://www.helloasso.com/associations/pumas/widget-b',
};

describe('Page Inscription', () => {
  let response$: Subject<PublicRegistrationDto>;
  let registration: ReturnType<typeof vi.fn>;
  let documents: ReturnType<typeof vi.fn>;

  function setup(
    email: string | null = DEFAULT_SITE_DATA.email ?? null,
    documentsFail = false,
  ) {
    response$ = new Subject<PublicRegistrationDto>();
    registration = vi.fn(() => response$);
    documents = vi.fn(() =>
      documentsFail
        ? throwError(() => new Error('boom'))
        : of({
            documents: [
              {
                fileName: 'Charte du club.pdf',
                label: 'Charte du club',
                extension: 'pdf',
                sizeBytes: 104_000,
              },
            ],
          }),
    );
    TestBed.configureTestingModule({
      providers: [
        { provide: RegistrationApi, useValue: { registration, documents } },
        {
          provide: SITE_DATA,
          useValue: { ...DEFAULT_SITE_DATA, email: email ?? undefined },
        },
      ],
    });
    const fixture = TestBed.createComponent(RegistrationPage);
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;
    return {
      fixture,
      root,
      emit(value: PublicRegistrationDto) {
        response$.next(value);
        fixture.detectChanges();
      },
      fail(status: number) {
        response$.error(new HttpErrorResponse({ status }));
        fixture.detectChanges();
      },
      h2s: () =>
        Array.from(root.querySelectorAll('h2')).map((h) =>
          h.textContent?.trim(),
        ),
      documents,
      iframes: () => root.querySelectorAll('iframe'),
      radios: () =>
        Array.from(
          root.querySelectorAll<HTMLInputElement>('input[type="radio"]'),
        ),
      fallbackLinks: () =>
        root.querySelectorAll('a[href^="https://www.helloasso.com"]'),
    };
  }

  it('rend un h1 Inscription et les trois sections du club', () => {
    const page = setup();
    expect(page.root.querySelector('h1')?.textContent?.trim()).toBe(
      'Inscription',
    );
    expect(page.h2s()).toEqual(CLUB_TITLES);
  });

  it('appelle l’API une seule fois', () => {
    setup();
    expect(registration).toHaveBeenCalledTimes(1);
  });

  describe('chargement', () => {
    it('marque la zone occupée, affiche un squelette, le texte du club et aucune iframe', () => {
      const page = setup();
      expect(page.root.querySelector('[aria-busy="true"]')).not.toBeNull();
      expect(page.root.querySelector('.state-skeleton')).not.toBeNull();
      expect(
        page.root.querySelector('.form-skeleton[aria-hidden="true"]'),
      ).not.toBeNull();
      expect(page.h2s()).toEqual(CLUB_TITLES);
      expect(page.iframes().length).toBe(0);
    });

    it('retire aria-busy une fois chargé', () => {
      const page = setup();
      page.emit({ status: 'closed' });
      expect(page.root.querySelector('[aria-busy="true"]')).toBeNull();
      expect(page.root.querySelector('.state-skeleton')).toBeNull();
      expect(page.root.querySelector('.form-skeleton')).toBeNull();
    });
  });

  describe('un formulaire', () => {
    it('affiche titre, phrase de fin et iframe sans groupe radio', () => {
      const page = setup();
      page.emit({ status: 'open', forms: [FORM_A] });
      expect(page.h2s()).toContain(FORM_A.title);
      expect(page.root.textContent).toContain(
        "Inscriptions ouvertes jusqu'au dimanche 31 janvier 2027",
      );
      expect(page.iframes().length).toBe(1);
      expect(page.iframes()[0].getAttribute('src')).toBe(FORM_A.widgetUrl);
      expect(page.root.querySelector('[role="radiogroup"]')).toBeNull();
    });

    it('n’affiche pas de phrase sans salesEndAt', () => {
      const page = setup();
      page.emit({ status: 'open', forms: [FORM_B] });
      expect(page.root.textContent).not.toContain('Inscriptions ouvertes');
      expect(page.iframes()[0].getAttribute('src')).toBe(FORM_B.widgetUrl);
    });
  });

  it('place la zone d’état avant la première section du club, avant le formulaire', () => {
    const page = setup();
    page.emit({ status: 'open', forms: [FORM_A] });
    const state = page.root.querySelector('.state') as Element;
    const section = page.root.querySelector('.club section') as Element;
    const form = page.root.querySelector('app-helloasso-frame') as Element;
    const follows = (a: Element, b: Element) =>
      Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
    expect(follows(state, section)).toBe(true);
    expect(follows(section, form)).toBe(true);
  });

  describe('plusieurs formulaires', () => {
    it('propose un groupe radio étiqueté, sans option cochée ni iframe', () => {
      const page = setup();
      page.emit({ status: 'open', forms: [FORM_A, FORM_B] });
      const group = page.root.querySelector('[role="radiogroup"]');
      expect(group).not.toBeNull();
      const labelId = group?.getAttribute('aria-labelledby') ?? '';
      expect(page.root.querySelector(`#${labelId}`)?.textContent?.trim()).toBe(
        'Choisissez votre formulaire',
      );
      const labels = Array.from(group?.querySelectorAll('label') ?? []);
      expect(labels.length).toBe(2);
      expect(labels[0].textContent).toContain(FORM_A.title);
      expect(labels[0].textContent).toContain('dimanche 31 janvier 2027');
      expect(labels[1].textContent).toContain(FORM_B.title);
      expect(page.radios().every((r) => !r.checked)).toBe(true);
      expect(page.iframes().length).toBe(0);
      expect(page.fallbackLinks().length).toBe(0);
    });

    it('partage le même name entre les options', () => {
      const page = setup();
      page.emit({ status: 'open', forms: [FORM_A, FORM_B] });
      const names = page.radios().map((r) => r.name);
      expect(names).toEqual(['registration-form', 'registration-form']);
    });

    it('affiche l’iframe et le lien de secours du formulaire choisi, une seule iframe à la fois', () => {
      const page = setup();
      page.emit({ status: 'open', forms: [FORM_A, FORM_B] });
      page.radios()[1].click();
      page.fixture.detectChanges();
      expect(page.iframes().length).toBe(1);
      expect(page.iframes()[0].getAttribute('src')).toBe(FORM_B.widgetUrl);
      expect(page.fallbackLinks()[0].getAttribute('href')).toBe(FORM_B.url);
      page.radios()[0].click();
      page.fixture.detectChanges();
      expect(page.iframes().length).toBe(1);
      expect(page.iframes()[0].getAttribute('src')).toBe(FORM_A.widgetUrl);
    });
  });

  describe('fermé', () => {
    it('affiche le message, la phrase de contact et le texte du club', () => {
      const page = setup();
      page.emit({ status: 'closed' });
      expect(page.root.textContent).toContain(
        'Les inscriptions sont fermées pour le moment.',
      );
      expect(page.root.textContent).toContain(
        'Pour être prévenu de la prochaine ouverture, écrivez-nous à',
      );
      expect(
        page.root.querySelector('.state a[href="mailto:paupumas@gmail.com"]'),
      ).not.toBeNull();
      expect(page.h2s()).toEqual(CLUB_TITLES);
      expect(page.iframes().length).toBe(0);
    });

    it('masque la phrase de contact sans e-mail', () => {
      const page = setup(null);
      page.emit({ status: 'closed' });
      expect(page.root.textContent).toContain('sont fermées');
      expect(page.root.textContent).not.toContain('Pour être prévenu');
    });
  });

  describe('indisponible', () => {
    it.each([502, 503, 0])(
      'affiche le message d’indisponibilité sur erreur %i, sans code',
      (status) => {
        const page = setup();
        page.fail(status);
        const alert = page.root.querySelector('[role="alert"]');
        expect(alert?.textContent?.trim()).toBe(
          "Le formulaire d'inscription est indisponible pour le moment.",
        );
        expect(page.root.textContent).toContain('Pour être prévenu');
        expect(page.iframes().length).toBe(0);
        expect(registration).toHaveBeenCalledTimes(1);
      },
    );

    it.each([
      ['forms vide', { status: 'open', forms: [] }],
      ['forms absent', { status: 'open' }],
    ])('traite une réponse open avec %s comme indisponible', (_t, body) => {
      const page = setup();
      page.emit(body as PublicRegistrationDto);
      expect(page.root.querySelector('[role="alert"]')?.textContent).toContain(
        'indisponible',
      );
      expect(page.iframes().length).toBe(0);
    });
  });

  describe('documents à télécharger', () => {
    it('reste affiché quand les formulaires sont fermés ou indisponibles', () => {
      const closed = setup();
      closed.emit({ status: 'closed' });
      expect(closed.h2s()).toEqual(CLUB_TITLES);
      expect(
        closed.root.querySelectorAll('a[href*="/documents/"]').length,
      ).toBe(1);
      TestBed.resetTestingModule();
      const unavailable = setup();
      unavailable.fail(503);
      expect(unavailable.h2s()).toEqual(CLUB_TITLES);
    });

    it('n’empêche pas l’iframe du formulaire quand documents() échoue', () => {
      const page = setup(undefined, true);
      page.emit({ status: 'open', forms: [FORM_A] });
      expect(page.iframes().length).toBe(1);
      expect(page.root.textContent).toContain(
        'Les documents sont indisponibles pour le moment.',
      );
    });
  });
});
