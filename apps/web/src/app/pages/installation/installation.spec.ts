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
import { Installation } from './installation';

/** Double d'`InstallationService` : signaux pilotables par test. */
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
  plateforme?: Plateforme;
  installee?: boolean;
  prompt?: boolean;
  queryParams?: Record<string, string>;
}

async function rendre({
  plateforme = 'autre',
  installee = false,
  prompt = false,
  queryParams = {},
}: Options = {}) {
  const service = new FakeInstallationService();
  service.plateforme.set(plateforme);
  service.estInstallee.set(installee);
  service.promptDisponible.set(prompt);
  TestBed.configureTestingModule({
    imports: [Installation],
    providers: [
      provideRouter([]),
      provideNoopAnimations(),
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
  // Annonces lecteur d'écran : espionnées (le LiveAnnouncer réel écrit dans
  // une région live qu'il crée lui-même sous <body>).
  const annonce = vi
    .spyOn(TestBed.inject(LiveAnnouncer), 'announce')
    .mockResolvedValue();
  const fixture = TestBed.createComponent(Installation);
  await fixture.whenStable();
  fixture.detectChanges();
  return { fixture, service, annonce };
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

function titresEtapes(fixture: ComponentFixture<Installation>): string[] {
  return qa(fixture, '[data-testid="etapes"] li .inst__etape-titre').map((el) =>
    (el.textContent ?? '').trim(),
  );
}

describe('Installation — en-tête et sélecteur', () => {
  it('affiche le titre, le kicker et l’intro', async () => {
    const { fixture } = await rendre();
    const html = (fixture.nativeElement as HTMLElement).textContent ?? '';
    expect(q(fixture, 'h1')?.textContent).toContain(
      "Installer l'application Pumas de Pau",
    );
    expect(html).toContain('Application');
    expect(html).toContain('sans passer par un store');
  });

  it('propose un sélecteur Android / iPhone-iPad, Android par défaut quand l’OS est « autre »', async () => {
    const { fixture } = await rendre({ plateforme: 'autre' });
    expect(q(fixture, '[data-testid="os-android"]')).toBeTruthy();
    expect(q(fixture, '[data-testid="os-ios"]')).toBeTruthy();
    expect(titresEtapes(fixture)[0]).toBe('Ouvrez le menu');
    expect(q(fixture, '[data-testid="info"]')?.textContent).toContain(
      'Utilisez Chrome',
    );
  });

  it('affiche le guide iOS d’emblée quand la plateforme est ios', async () => {
    const { fixture } = await rendre({ plateforme: 'ios' });
    expect(titresEtapes(fixture)[0]).toBe('Touchez Partager');
    expect(q(fixture, '[data-testid="info"]')?.textContent).toContain(
      'Utilisez Safari',
    );
  });

  it('bascule vers l’autre guide via le sélecteur', async () => {
    const { fixture } = await rendre({ plateforme: 'android' });
    q<HTMLButtonElement>(fixture, '[data-testid="os-ios"] button')?.click();
    fixture.detectChanges();
    expect(titresEtapes(fixture)[0]).toBe('Touchez Partager');

    q<HTMLButtonElement>(fixture, '[data-testid="os-android"] button')?.click();
    fixture.detectChanges();
    expect(titresEtapes(fixture)[0]).toBe('Ouvrez le menu');
  });
});

describe('Installation — étapes illustrées', () => {
  it('rend 4 étapes numérotées avec une illustration au alt non vide (Android puis iOS)', async () => {
    const { fixture } = await rendre({ plateforme: 'android' });
    for (const os of ['android', 'ios'] as const) {
      q<HTMLButtonElement>(fixture, `[data-testid="os-${os}"] button`)?.click();
      fixture.detectChanges();
      const items = qa(fixture, '[data-testid="etapes"] li');
      expect(items).toHaveLength(4);
      items.forEach((li, i) => {
        expect(li.querySelector('.inst__numero')?.textContent?.trim()).toBe(
          String(i + 1),
        );
        const img = li.querySelector<HTMLImageElement>('img');
        expect(img?.getAttribute('src')).toMatch(/^\/installation\/.+\.svg$/);
        expect((img?.getAttribute('alt') ?? '').trim()).not.toBe('');
      });
    }
  });

  it('la note « Autre navigateur » n’existe que pour Android', async () => {
    const { fixture } = await rendre({ plateforme: 'android' });
    expect(q(fixture, '[data-testid="note-autres"]')?.textContent).toContain(
      'Samsung Internet',
    );
    q<HTMLButtonElement>(fixture, '[data-testid="os-ios"] button')?.click();
    fixture.detectChanges();
    expect(q(fixture, '[data-testid="note-autres"]')).toBeFalsy();
  });
});

describe('Installation — prompt natif (Android)', () => {
  it('sans événement retenu : ni encart natif ni sous-titre « Ou pas à pas »', async () => {
    const { fixture } = await rendre({ plateforme: 'android', prompt: false });
    expect(q(fixture, '[data-testid="natif"]')).toBeFalsy();
    expect(q(fixture, '[data-testid="sous-titre-guide"]')).toBeFalsy();
  });

  it('avec événement retenu : encart, bouton « Installer maintenant » et sous-titre', async () => {
    const { fixture } = await rendre({ plateforme: 'android', prompt: true });
    expect(q(fixture, '[data-testid="natif"]')?.textContent).toContain(
      'en un geste',
    );
    expect(
      q(fixture, '[data-testid="installer-maintenant"]')?.textContent,
    ).toContain('Installer maintenant');
    expect(
      q(fixture, '[data-testid="sous-titre-guide"]')?.textContent,
    ).toContain('Ou pas à pas');
  });

  it('acceptation : message de confirmation annoncé, guide toujours présent', async () => {
    const { fixture, service, annonce } = await rendre({
      plateforme: 'android',
      prompt: true,
    });
    service.demanderInstallation.mockResolvedValue('acceptee');

    q<HTMLButtonElement>(
      fixture,
      '[data-testid="installer-maintenant"]',
    )?.click();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(service.demanderInstallation).toHaveBeenCalledOnce();
    const ok = q(fixture, '[data-testid="natif-acceptee"]');
    expect(ok?.textContent).toContain('Installation lancée');
    // Annonce via LiveAnnouncer (région live persistante) : l'encart inséré
    // par @if ne porte pas de rôle live, pour éviter une double annonce.
    expect(annonce).toHaveBeenCalledExactlyOnceWith(
      "Installation lancée, l'icône apparaît sur votre écran d'accueil.",
      'polite',
    );
    expect(ok?.getAttribute('role')).toBeNull();
    expect(q(fixture, '[data-testid="installer-maintenant"]')).toBeFalsy();
    expect(qa(fixture, '[data-testid="etapes"] li')).toHaveLength(4);
  });

  it('refus : message d’aide annoncé, bouton retiré, guide toujours présent', async () => {
    const { fixture, service, annonce } = await rendre({
      plateforme: 'android',
      prompt: true,
    });
    service.demanderInstallation.mockResolvedValue('refusee');

    q<HTMLButtonElement>(
      fixture,
      '[data-testid="installer-maintenant"]',
    )?.click();
    await fixture.whenStable();
    fixture.detectChanges();

    const aide = q(fixture, '[data-testid="natif-refusee"]');
    expect(aide?.textContent).toContain('Suivez le guide ci-dessous');
    expect(aide?.getAttribute('role')).toBeNull();
    expect(annonce).toHaveBeenCalledExactlyOnceWith(
      "Fenêtre d'installation fermée. Suivez le guide ci-dessous, ou rechargez la page pour réessayer.",
      'polite',
    );
    expect(q(fixture, '[data-testid="installer-maintenant"]')).toBeFalsy();
    expect(qa(fixture, '[data-testid="etapes"] li')).toHaveLength(4);
  });

  it('jamais d’encart natif sur le guide iOS, même si un prompt est retenu', async () => {
    const { fixture } = await rendre({ plateforme: 'ios', prompt: true });
    expect(q(fixture, '[data-testid="natif"]')).toBeFalsy();
    expect(q(fixture, '[data-testid="installer-maintenant"]')).toBeFalsy();
  });
});

describe('Installation — double tap avant résolution', () => {
  it('ignore un second appel résolu « indisponible » pendant que le premier est en attente', async () => {
    const { fixture, service, annonce } = await rendre({
      plateforme: 'android',
      prompt: true,
    });
    let resoudrePremier!: (resultat: ResultatInstallation) => void;
    service.demanderInstallation
      .mockImplementationOnce(
        () =>
          new Promise<ResultatInstallation>((resolve) => {
            resoudrePremier = resolve;
          }),
      )
      .mockResolvedValueOnce('indisponible');

    const bouton = () =>
      q<HTMLButtonElement>(fixture, '[data-testid="installer-maintenant"]');
    bouton()?.click();
    bouton()?.click();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(service.demanderInstallation).toHaveBeenCalledTimes(2);
    expect(bouton()).toBeTruthy();
    expect(q(fixture, '[data-testid^="natif-"]')).toBeNull();
    expect(annonce).not.toHaveBeenCalled();

    resoudrePremier('acceptee');
    await fixture.whenStable();
    fixture.detectChanges();

    expect(q(fixture, '[data-testid="natif-acceptee"]')?.textContent).toContain(
      'Installation lancée',
    );
    expect(annonce).toHaveBeenCalledExactlyOnceWith(
      "Installation lancée, l'icône apparaît sur votre écran d'accueil.",
      'polite',
    );
  });
});

describe('Installation — présélection par ?os=', () => {
  it('?os=ios l’emporte sur la détection (plateforme android)', async () => {
    const { fixture } = await rendre({
      plateforme: 'android',
      queryParams: { os: 'ios' },
    });
    expect(titresEtapes(fixture)[0]).toBe('Touchez Partager');
    expect(q(fixture, '[data-testid="info"]')?.textContent).toContain(
      'Utilisez Safari',
    );
  });

  it('?os=android l’emporte sur la détection (plateforme ios)', async () => {
    const { fixture } = await rendre({
      plateforme: 'ios',
      queryParams: { os: 'android' },
    });
    expect(titresEtapes(fixture)[0]).toBe('Ouvrez le menu');
  });

  it('un ?os= inconnu laisse la détection décider', async () => {
    const { fixture } = await rendre({
      plateforme: 'android',
      queryParams: { os: 'inconnu' },
    });
    expect(titresEtapes(fixture)[0]).toBe('Ouvrez le menu');
  });

  it('sans ?os=, la détection décide (comportement inchangé)', async () => {
    const { fixture } = await rendre({ plateforme: 'ios' });
    expect(titresEtapes(fixture)[0]).toBe('Touchez Partager');
  });
});

describe('Installation — app déjà installée (standalone)', () => {
  it('remplace sélecteur et guides par l’encart « déjà installée » + retour accueil', async () => {
    const { fixture } = await rendre({
      plateforme: 'android',
      installee: true,
    });
    const encart = q(fixture, '[data-testid="deja-installee"]');
    expect(encart?.getAttribute('role')).toBe('status');
    expect(encart?.textContent).toContain('déjà installée sur cet appareil');
    expect(encart?.querySelector('a[routerLink="/"]')?.textContent).toContain(
      "Retour à l'accueil",
    );
    expect(q(fixture, '[data-testid="os-android"]')).toBeFalsy();
    expect(q(fixture, '[data-testid="etapes"]')).toBeFalsy();
    expect(q(fixture, '[data-testid="natif"]')).toBeFalsy();
  });
});
