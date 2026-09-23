import { DOCUMENT } from '@angular/common';
import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import {
  InstallationService,
  type BeforeInstallPromptEvent,
} from './installation.service';

const UA_ANDROID =
  'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/126.0.0.0 Mobile Safari/537.36';
const UA_IPHONE =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 Version/17.5 Mobile/15E148 Safari/604.1';
const UA_WINDOWS =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/126.0.0.0 Safari/537.36';

interface OptionsFenetre {
  userAgent?: string;
  platform?: string;
  maxTouchPoints?: number;
  standalone?: boolean;
  displayModeStandalone?: boolean;
  sansMatchMedia?: boolean;
}

/**
 * Double de `window` : navigator pilotable, `matchMedia` optionnel,
 * bus d'événements minimal (`emettre`) et bascule du media query
 * (`changerModeStandalone`).
 */
function fenetreFactice(o: OptionsFenetre = {}) {
  const listeners = new Map<string, EventListener[]>();
  const mqListeners: ((e: { matches: boolean }) => void)[] = [];
  const matchMedia = () => ({
    matches: o.displayModeStandalone ?? false,
    addEventListener: (
      _type: string,
      fn: (e: { matches: boolean }) => void,
    ) => {
      mqListeners.push(fn);
    },
  });
  return {
    navigator: {
      userAgent: o.userAgent ?? UA_WINDOWS,
      platform: o.platform ?? 'Win32',
      maxTouchPoints: o.maxTouchPoints ?? 0,
      standalone: o.standalone,
    },
    matchMedia: o.sansMatchMedia ? undefined : matchMedia,
    addEventListener: (type: string, fn: EventListener) => {
      listeners.set(type, [...(listeners.get(type) ?? []), fn]);
    },
    emettre: (type: string, event: Event) => {
      listeners.get(type)?.forEach((fn) => fn(event));
    },
    changerModeStandalone: (matches: boolean) => {
      mqListeners.forEach((fn) => fn({ matches }));
    },
  };
}

function creerService(o?: OptionsFenetre) {
  const fenetre = fenetreFactice(o);
  TestBed.configureTestingModule({
    providers: [{ provide: DOCUMENT, useValue: { defaultView: fenetre } }],
  });
  return { service: TestBed.inject(InstallationService), fenetre };
}

/** Événement `beforeinstallprompt` factice, `prompt`/`userChoice` pilotés. */
function evenementPrompt(
  outcome: 'accepted' | 'dismissed',
  options: { userChoiceRejette?: boolean } = {},
) {
  const event = new Event('beforeinstallprompt') as BeforeInstallPromptEvent;
  const preventDefault = vi.fn();
  const prompt = vi.fn().mockResolvedValue(undefined);
  Object.defineProperties(event, {
    preventDefault: { value: preventDefault },
    prompt: { value: prompt },
    // Getter : la promesse rejetée n'est créée qu'à la lecture, donc
    // immédiatement consommée par le service (pas de rejet non géré).
    userChoice: {
      get: () =>
        options.userChoiceRejette
          ? Promise.reject(new Error('fermée'))
          : Promise.resolve({ outcome }),
    },
  });
  return { event, preventDefault, prompt };
}

describe('InstallationService — plateforme', () => {
  it('expose la plateforme détectée et estMobile (Android)', () => {
    const { service } = creerService({ userAgent: UA_ANDROID });
    expect(service.plateforme()).toBe('android');
    expect(service.estMobile()).toBe(true);
  });

  it('expose « autre » et estMobile=false sur un desktop', () => {
    const { service } = creerService({ userAgent: UA_WINDOWS });
    expect(service.plateforme()).toBe('autre');
    expect(service.estMobile()).toBe(false);
  });

  it('sans fenêtre (defaultView null) : valeurs sûres', () => {
    TestBed.configureTestingModule({
      providers: [{ provide: DOCUMENT, useValue: { defaultView: null } }],
    });
    const service = TestBed.inject(InstallationService);
    expect(service.plateforme()).toBe('autre');
    expect(service.estInstallee()).toBe(false);
    expect(service.promptDisponible()).toBe(false);
  });
});

describe('InstallationService — estInstallee (mode standalone)', () => {
  it('est faux par défaut dans un onglet navigateur', () => {
    const { service } = creerService();
    expect(service.estInstallee()).toBe(false);
  });

  it('est vrai quand display-mode: standalone correspond', () => {
    const { service } = creerService({ displayModeStandalone: true });
    expect(service.estInstallee()).toBe(true);
  });

  it('est vrai via navigator.standalone (Safari iOS)', () => {
    const { service } = creerService({
      userAgent: UA_IPHONE,
      standalone: true,
    });
    expect(service.estInstallee()).toBe(true);
  });

  it('suit le changement du media query', () => {
    const { service, fenetre } = creerService();
    expect(service.estInstallee()).toBe(false);
    fenetre.changerModeStandalone(true);
    expect(service.estInstallee()).toBe(true);
  });

  it('reste faux sans matchMedia (jsdom, vieux WebView) et ne lève pas', () => {
    const { service } = creerService({ sansMatchMedia: true });
    expect(service.estInstallee()).toBe(false);
  });
});

describe('InstallationService — beforeinstallprompt', () => {
  it('retient l’événement (preventDefault) et signale promptDisponible', () => {
    const { service, fenetre } = creerService({ userAgent: UA_ANDROID });
    const { event, preventDefault } = evenementPrompt('accepted');
    expect(service.promptDisponible()).toBe(false);

    fenetre.emettre('beforeinstallprompt', event);

    expect(preventDefault).toHaveBeenCalledOnce();
    expect(service.promptDisponible()).toBe(true);
  });

  it('demanderInstallation() → « acceptee », prompt appelé, prompt consommé', async () => {
    const { service, fenetre } = creerService({ userAgent: UA_ANDROID });
    const { event, prompt } = evenementPrompt('accepted');
    fenetre.emettre('beforeinstallprompt', event);

    await expect(service.demanderInstallation()).resolves.toBe('acceptee');

    expect(prompt).toHaveBeenCalledOnce();
    expect(service.promptDisponible()).toBe(false);
  });

  it('demanderInstallation() → « refusee » quand l’utilisateur ferme la boîte', async () => {
    const { service, fenetre } = creerService({ userAgent: UA_ANDROID });
    fenetre.emettre('beforeinstallprompt', evenementPrompt('dismissed').event);

    await expect(service.demanderInstallation()).resolves.toBe('refusee');
    expect(service.promptDisponible()).toBe(false);
  });

  it('demanderInstallation() → « refusee » si userChoice rejette', async () => {
    const { service, fenetre } = creerService({ userAgent: UA_ANDROID });
    fenetre.emettre(
      'beforeinstallprompt',
      evenementPrompt('accepted', { userChoiceRejette: true }).event,
    );

    await expect(service.demanderInstallation()).resolves.toBe('refusee');
  });

  it('demanderInstallation() → « indisponible » sans événement retenu', async () => {
    const { service } = creerService({ userAgent: UA_ANDROID });
    await expect(service.demanderInstallation()).resolves.toBe('indisponible');
  });

  it('un second appel (double tap) → « indisponible », prompt appelé une seule fois', async () => {
    const { service, fenetre } = creerService({ userAgent: UA_ANDROID });
    const { event, prompt } = evenementPrompt('accepted');
    fenetre.emettre('beforeinstallprompt', event);

    const premier = service.demanderInstallation();
    const second = service.demanderInstallation();

    await expect(premier).resolves.toBe('acceptee');
    await expect(second).resolves.toBe('indisponible');
    expect(prompt).toHaveBeenCalledOnce();
  });

  it('appinstalled retire la disponibilité du prompt', () => {
    const { service, fenetre } = creerService({ userAgent: UA_ANDROID });
    fenetre.emettre('beforeinstallprompt', evenementPrompt('accepted').event);
    expect(service.promptDisponible()).toBe(true);

    fenetre.emettre('appinstalled', new Event('appinstalled'));

    expect(service.promptDisponible()).toBe(false);
  });
});
