import { LiveAnnouncer } from '@angular/cdk/a11y';
import { computed, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import {
  ActivatedRoute,
  convertToParamMap,
  provideRouter,
} from '@angular/router';
import { vi } from 'vitest';
import type { Plateforme } from '../../core/pwa/plateforme';
import {
  InstallationService,
  type ResultatInstallation,
} from '../../core/pwa/installation.service';
import { USER_AGENT } from '../../core/pwa/ios-guide-variant';
import { Installation } from './installation';

/** `InstallationService` double: signals driven by each test. */
class FakeInstallationService {
  readonly plateforme = signal<Plateforme>('autre');
  readonly estMobile = computed(() => this.plateforme() !== 'autre');
  readonly estInstallee = signal(false);
  readonly promptDisponible = signal(false);
  readonly demanderInstallation = vi
    .fn<() => Promise<ResultatInstallation>>()
    .mockResolvedValue('acceptee');
}

interface Options {
  platform?: Plateforme;
  installed?: boolean;
  prompt?: boolean;
  queryParams?: Record<string, string>;
  userAgent?: string;
}

async function render({
  platform = 'autre',
  installed = false,
  prompt = false,
  queryParams = {},
  userAgent = '',
}: Options = {}) {
  const service = new FakeInstallationService();
  service.plateforme.set(platform);
  service.estInstallee.set(installed);
  service.promptDisponible.set(prompt);
  TestBed.configureTestingModule({
    imports: [Installation],
    providers: [
      provideRouter([]),
      provideNoopAnimations(),
      { provide: USER_AGENT, useValue: userAgent },
      {
        provide: InstallationService,
        useValue: service as unknown as InstallationService,
      },
      {
        provide: ActivatedRoute,
        useValue: {
          snapshot: { queryParamMap: convertToParamMap(queryParams) },
        },
      },
    ],
  });
  // Screen reader announcements: spied on (the real LiveAnnouncer writes to
  // a live region it creates itself under <body>).
  const announce = vi
    .spyOn(TestBed.inject(LiveAnnouncer), 'announce')
    .mockResolvedValue();
  const fixture = TestBed.createComponent(Installation);
  await fixture.whenStable();
  fixture.detectChanges();
  return { fixture, service, announce };
}

function q<T extends Element = HTMLElement>(
  fixture: ComponentFixture<Installation>,
  selector: string,
): T | null {
  return (fixture.nativeElement as HTMLElement).querySelector<T>(selector);
}

function qa(fixture: ComponentFixture<Installation>, selector: string) {
  return Array.from(
    (fixture.nativeElement as HTMLElement).querySelectorAll(selector),
  );
}

function stepTitles(fixture: ComponentFixture<Installation>): string[] {
  return qa(fixture, '[data-testid="steps"] li .inst__step-title').map((el) =>
    (el.textContent ?? '').trim(),
  );
}

describe('Installation — en-tête et sélecteur', () => {
  it('affiche le titre, le kicker et l’intro', async () => {
    const { fixture } = await render();
    const html = (fixture.nativeElement as HTMLElement).textContent ?? '';
    expect(q(fixture, 'h1')?.textContent).toContain(
      "Installer l'application Pumas de Pau",
    );
    expect(q(fixture, '.page__kicker')?.textContent).toContain('Application');
    expect(q(fixture, '.page__actions mat-button-toggle-group')).toBeTruthy();
    expect(html).toContain('Application');
    expect(html).toContain('sans passer par un store');
  });

  it('propose un sélecteur Android / iPhone-iPad, Android par défaut quand l’OS est « autre »', async () => {
    const { fixture } = await render({ platform: 'autre' });
    expect(q(fixture, '[data-testid="os-android"]')).toBeTruthy();
    expect(q(fixture, '[data-testid="os-ios"]')).toBeTruthy();
    expect(stepTitles(fixture)[0]).toBe('Ouvrez le menu');
    expect(q(fixture, '[data-testid="info"]')?.textContent).toContain(
      'Utilisez Chrome',
    );
  });

  it('affiche le guide iOS d’emblée quand la plateforme est ios', async () => {
    const { fixture } = await render({ platform: 'ios' });
    expect(stepTitles(fixture)[0]).toBe('Touchez Partager');
    expect(q(fixture, '[data-testid="info"]')?.textContent).toContain(
      'Utilisez Safari',
    );
  });

  it('bascule vers l’autre guide via le sélecteur', async () => {
    const { fixture } = await render({ platform: 'android' });
    q<HTMLButtonElement>(fixture, '[data-testid="os-ios"] button')?.click();
    fixture.detectChanges();
    expect(stepTitles(fixture)[0]).toBe('Touchez Partager');

    q<HTMLButtonElement>(fixture, '[data-testid="os-android"] button')?.click();
    fixture.detectChanges();
    expect(stepTitles(fixture)[0]).toBe('Ouvrez le menu');
  });
});

describe('Installation — étapes illustrées', () => {
  it('rend 4 étapes numérotées avec une illustration au alt non vide (Android puis iOS)', async () => {
    const { fixture } = await render({ platform: 'android' });
    for (const os of ['android', 'ios'] as const) {
      q<HTMLButtonElement>(fixture, `[data-testid="os-${os}"] button`)?.click();
      fixture.detectChanges();
      const items = qa(fixture, '[data-testid="steps"] li');
      expect(items).toHaveLength(4);
      items.forEach((li, i) => {
        expect(li.querySelector('.inst__number')?.textContent?.trim()).toBe(
          String(i + 1),
        );
        const img = li.querySelector<HTMLImageElement>('img');
        expect(img?.getAttribute('src')).toMatch(/^\/installation\/.+\.svg$/);
        expect((img?.getAttribute('alt') ?? '').trim()).not.toBe('');
      });
    }
  });

  it('la note « Autre navigateur » n’existe que pour Android', async () => {
    const { fixture } = await render({ platform: 'android' });
    expect(
      q(fixture, '[data-testid="other-browsers-note"]')?.textContent,
    ).toContain('Samsung Internet');
    q<HTMLButtonElement>(fixture, '[data-testid="os-ios"] button')?.click();
    fixture.detectChanges();
    expect(q(fixture, '[data-testid="other-browsers-note"]')).toBeFalsy();
  });
});

describe('Installation — prompt natif (Android)', () => {
  it('sans événement retenu : ni encart natif ni sous-titre « Ou pas à pas »', async () => {
    const { fixture } = await render({ platform: 'android', prompt: false });
    expect(q(fixture, '[data-testid="native"]')).toBeFalsy();
    expect(q(fixture, '[data-testid="guide-subtitle"]')).toBeFalsy();
  });

  it('avec événement retenu : encart, bouton « Installer maintenant » et sous-titre', async () => {
    const { fixture } = await render({ platform: 'android', prompt: true });
    expect(q(fixture, '[data-testid="native"]')?.textContent).toContain(
      'en un geste',
    );
    expect(q(fixture, '[data-testid="install-now"]')?.textContent).toContain(
      'Installer maintenant',
    );
    expect(q(fixture, '[data-testid="guide-subtitle"]')?.textContent).toContain(
      'Ou pas à pas',
    );
  });

  it('acceptation : message de confirmation annoncé, guide toujours présent', async () => {
    const { fixture, service, announce } = await render({
      platform: 'android',
      prompt: true,
    });
    service.demanderInstallation.mockResolvedValue('acceptee');

    q<HTMLButtonElement>(fixture, '[data-testid="install-now"]')?.click();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(service.demanderInstallation).toHaveBeenCalledOnce();
    const ok = q(fixture, '[data-testid="native-accepted"]');
    expect(ok?.textContent).toContain('Installation lancée');
    // Announced via LiveAnnouncer (persistent live region): the panel
    // inserted by @if has no live role, to avoid a double announcement.
    expect(announce).toHaveBeenCalledExactlyOnceWith(
      "Installation lancée, l'icône apparaît sur votre écran d'accueil.",
      'polite',
    );
    expect(ok?.getAttribute('role')).toBeNull();
    expect(q(fixture, '[data-testid="install-now"]')).toBeFalsy();
    expect(qa(fixture, '[data-testid="steps"] li')).toHaveLength(4);
  });

  it('refus : message d’aide annoncé, bouton retiré, guide toujours présent', async () => {
    const { fixture, service, announce } = await render({
      platform: 'android',
      prompt: true,
    });
    service.demanderInstallation.mockResolvedValue('refusee');

    q<HTMLButtonElement>(fixture, '[data-testid="install-now"]')?.click();
    await fixture.whenStable();
    fixture.detectChanges();

    const help = q(fixture, '[data-testid="native-dismissed"]');
    expect(help?.textContent).toContain('Suivez le guide ci-dessous');
    expect(help?.getAttribute('role')).toBeNull();
    expect(announce).toHaveBeenCalledExactlyOnceWith(
      "Fenêtre d'installation fermée. Suivez le guide ci-dessous, ou rechargez la page pour réessayer.",
      'polite',
    );
    expect(q(fixture, '[data-testid="install-now"]')).toBeFalsy();
    expect(qa(fixture, '[data-testid="steps"] li')).toHaveLength(4);
  });

  it('jamais d’encart natif sur le guide iOS, même si un prompt est retenu', async () => {
    const { fixture } = await render({ platform: 'ios', prompt: true });
    expect(q(fixture, '[data-testid="native"]')).toBeFalsy();
    expect(q(fixture, '[data-testid="install-now"]')).toBeFalsy();
  });
});

describe('Installation — double tap avant résolution', () => {
  it('ignore un second appel résolu « indisponible » pendant que le premier est en attente', async () => {
    const { fixture, service, announce } = await render({
      platform: 'android',
      prompt: true,
    });
    let resolveFirst!: (result: ResultatInstallation) => void;
    service.demanderInstallation
      .mockImplementationOnce(
        () =>
          new Promise<ResultatInstallation>((resolve) => {
            resolveFirst = resolve;
          }),
      )
      .mockResolvedValueOnce('indisponible');

    const button = () =>
      q<HTMLButtonElement>(fixture, '[data-testid="install-now"]');
    button()?.click();
    button()?.click();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(service.demanderInstallation).toHaveBeenCalledTimes(2);
    expect(button()).toBeTruthy();
    expect(q(fixture, '[data-testid^="native-"]')).toBeNull();
    expect(announce).not.toHaveBeenCalled();

    resolveFirst('acceptee');
    await fixture.whenStable();
    fixture.detectChanges();

    expect(
      q(fixture, '[data-testid="native-accepted"]')?.textContent,
    ).toContain('Installation lancée');
    expect(announce).toHaveBeenCalledExactlyOnceWith(
      "Installation lancée, l'icône apparaît sur votre écran d'accueil.",
      'polite',
    );
  });
});

const IPHONE_PREFIX =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko)';
const UA_SAFARI_27 = `${IPHONE_PREFIX} Version/27.0 Mobile/15E148 Safari/604.1`;
const UA_SAFARI_26 = `${IPHONE_PREFIX} Version/26.1 Mobile/15E148 Safari/604.1`;
const UA_SAFARI_17 =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1';
const UA_CHROME_IOS = `${IPHONE_PREFIX} CriOS/131.0.6778.73 Mobile/15E148 Safari/604.1`;
const UA_ANDROID_WEBVIEW =
  'Mozilla/5.0 (Linux; Android 14; Pixel 8 Build/AP1A; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/126.0.0.0 Mobile Safari/537.36';

const TEXT_27 =
  'Touchez le bouton à gauche de l’adresse, en bas de Safari, puis « Partager ». Si le carré avec une flèche vers le haut est déjà visible dans la barre, touchez-le directement.';
const TEXT_26 =
  'Touchez ⋯ dans la barre du bas de Safari, puis « Partager ». Si le carré avec une flèche vers le haut est déjà visible dans la barre, touchez-le directement.';
const TEXT_18 =
  'Le carré avec une flèche vers le haut, dans la barre du bas de Safari.';

function firstStep(fixture: ComponentFixture<Installation>) {
  return {
    count: qa(fixture, '[data-testid="steps"] li').length,
    text: q(fixture, '.inst__step-text')?.textContent?.trim(),
    image: q<HTMLImageElement>(fixture, '.inst__illustration')?.getAttribute(
      'src',
    ),
  };
}

describe('Installation — étape 1 iOS selon la version de Safari', () => {
  it.each([
    ['27', UA_SAFARI_27, TEXT_27, '/installation/ios-1-safari-27.svg'],
    ['26', UA_SAFARI_26, TEXT_26, '/installation/ios-1-safari-26.svg'],
    ['17', UA_SAFARI_17, TEXT_18, '/installation/ios-1-partager.svg'],
  ])(
    'Safari %s sur iPhone : texte et illustration de sa variante, 4 étapes',
    async (_version, userAgent, text, image) => {
      const { fixture } = await render({ platform: 'ios', userAgent });
      expect(firstStep(fixture)).toEqual({ count: 4, text, image });
    },
  );

  it('iPhone sans Version/ (Chrome) : variante 27', async () => {
    const { fixture } = await render({
      platform: 'ios',
      userAgent: UA_CHROME_IOS,
    });
    expect(firstStep(fixture).image).toBe('/installation/ios-1-safari-27.svg');
  });

  it('Android puis « iPhone / iPad » choisi : variante 27', async () => {
    const { fixture } = await render({
      platform: 'android',
      userAgent: UA_ANDROID_WEBVIEW,
    });
    q<HTMLButtonElement>(fixture, '[data-testid="os-ios"] button')?.click();
    fixture.detectChanges();
    expect(firstStep(fixture)).toEqual({
      count: 4,
      text: TEXT_27,
      image: '/installation/ios-1-safari-27.svg',
    });
  });

  it('ordinateur avec ?os=ios : variante 27', async () => {
    const { fixture } = await render({
      platform: 'autre',
      queryParams: { os: 'ios' },
    });
    expect(firstStep(fixture).image).toBe('/installation/ios-1-safari-27.svg');
  });

  it('le guide Android reste inchangé', async () => {
    const { fixture } = await render({
      platform: 'android',
      userAgent: UA_ANDROID_WEBVIEW,
    });
    expect(firstStep(fixture)).toEqual({
      count: 4,
      text: 'Touchez ⋮ en haut à droite de Chrome.',
      image: '/installation/android-1-menu.svg',
    });
  });
});

describe('Installation — présélection par ?os=', () => {
  it('?os=ios l’emporte sur la détection (plateforme android)', async () => {
    const { fixture } = await render({
      platform: 'android',
      queryParams: { os: 'ios' },
    });
    expect(stepTitles(fixture)[0]).toBe('Touchez Partager');
    expect(q(fixture, '[data-testid="info"]')?.textContent).toContain(
      'Utilisez Safari',
    );
  });

  it('?os=android l’emporte sur la détection (plateforme ios)', async () => {
    const { fixture } = await render({
      platform: 'ios',
      queryParams: { os: 'android' },
    });
    expect(stepTitles(fixture)[0]).toBe('Ouvrez le menu');
  });

  it('un ?os= inconnu laisse la détection décider', async () => {
    const { fixture } = await render({
      platform: 'android',
      queryParams: { os: 'inconnu' },
    });
    expect(stepTitles(fixture)[0]).toBe('Ouvrez le menu');
  });

  it('sans ?os=, la détection décide (comportement inchangé)', async () => {
    const { fixture } = await render({ platform: 'ios' });
    expect(stepTitles(fixture)[0]).toBe('Touchez Partager');
  });
});

describe('Installation — app déjà installée (standalone)', () => {
  it('remplace sélecteur et guides par l’encart « déjà installée » + lien « Retour »', async () => {
    const { fixture } = await render({
      platform: 'android',
      installed: true,
    });
    const panel = q(fixture, '[data-testid="already-installed"]');
    expect(panel?.getAttribute('role')).toBe('status');
    expect(panel?.textContent).toContain('déjà installée sur cet appareil');
    expect(panel?.querySelector('a[routerLink="/"]')?.textContent?.trim()).toBe(
      'Retour',
    );
    expect(q(fixture, '[data-testid="os-android"]')).toBeFalsy();
    expect(q(fixture, '.page__actions mat-button-toggle-group')).toBeFalsy();
    expect(q(fixture, '[data-testid="steps"]')).toBeFalsy();
    expect(q(fixture, '[data-testid="native"]')).toBeFalsy();
  });
});
