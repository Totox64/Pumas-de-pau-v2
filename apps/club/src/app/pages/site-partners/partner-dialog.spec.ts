import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { PARTNERS_ERROR_CODES, type PartnerDto } from '@pumas/shared-contracts';
import { vi } from 'vitest';
import { PartnerDialog, type PartnerDialogData } from './partner-dialog';

/** The element matching `selector`; fails the test when it is missing. */
function find<T extends Element>(root: ParentNode, selector: string): T {
  const found = root.querySelector<T>(selector);
  if (!found) throw new Error(`Élément introuvable : ${selector}`);
  return found;
}

function sizedFile(name: string, size = 29_000): File {
  const file = new File(['x'], name);
  Object.defineProperty(file, 'size', { value: size });
  return file;
}

const PARTNER: PartnerDto = {
  id: 'p-5',
  name: 'Totem',
  url: 'https://www.totem-vision.com',
  group: 'special',
  logoFileName: 'p-5.png',
};

const URL_ERROR = 'Le lien commence par http:// ou https://.';
const CONTROL_ERROR =
  'Le nom ne peut pas contenir de caractère de contrôle (tabulation, retour à la ligne).';

const realCreate = URL.createObjectURL;
const realRevoke = URL.revokeObjectURL;
let createObjectURL: ReturnType<typeof vi.fn>;
let revokeObjectURL: ReturnType<typeof vi.fn>;

beforeEach(() => {
  let next = 0;
  createObjectURL = vi.fn(() => `blob:preview-${++next}`);
  revokeObjectURL = vi.fn();
  URL.createObjectURL =
    createObjectURL as unknown as typeof URL.createObjectURL;
  URL.revokeObjectURL =
    revokeObjectURL as unknown as typeof URL.revokeObjectURL;
});

afterEach(() => {
  URL.createObjectURL = realCreate;
  URL.revokeObjectURL = realRevoke;
  TestBed.inject(HttpTestingController).verify();
});

async function setup(data: PartnerDialogData = {}) {
  const close = vi.fn();
  const ref = { close, disableClose: false };
  TestBed.configureTestingModule({
    imports: [PartnerDialog],
    providers: [
      provideHttpClient(),
      provideHttpClientTesting(),
      provideNoopAnimations(),
      { provide: MAT_DIALOG_DATA, useValue: data },
      { provide: MatDialogRef, useValue: ref },
    ],
  });
  const httpMock = TestBed.inject(HttpTestingController);
  const fixture = TestBed.createComponent(PartnerDialog);
  fixture.detectChanges();
  await fixture.whenStable();
  const el = fixture.nativeElement as HTMLElement;
  const settle = async () => {
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  };
  const byId = <T extends Element = HTMLElement>(id: string) =>
    find<T>(el, `[data-testid="${id}"]`);
  const submit = () => byId<HTMLButtonElement>('submit');
  const type = async (id: 'name' | 'url', value: string) => {
    const input = byId<HTMLInputElement>(id);
    input.value = value;
    input.dispatchEvent(new Event('input'));
    await settle();
  };
  const radios = () =>
    Array.from(el.querySelectorAll<HTMLInputElement>('input[type="radio"]'));
  const chooseGroup = async (label: string) => {
    const radio = radios().find((r) =>
      r.closest('label')?.textContent?.includes(label),
    );
    if (!radio) throw new Error(`Groupe introuvable : ${label}`);
    radio.click();
    await settle();
  };
  const pickLogo = async (file: File) => {
    const picker = byId<HTMLInputElement>('logo-picker');
    Object.defineProperty(picker, 'files', {
      value: [file],
      configurable: true,
    });
    picker.dispatchEvent(new Event('change'));
    await settle();
  };
  const fillAll = async () => {
    await type('name', 'Ville de Pau');
    await type('url', 'https://www.pau.fr/accueil');
    await chooseGroup('Nos partenaires');
    await pickLogo(sizedFile('ville-de-pau.png'));
  };
  return {
    fixture,
    el,
    httpMock,
    close,
    ref,
    settle,
    byId,
    submit,
    type,
    radios,
    chooseGroup,
    pickLogo,
    fillAll,
  };
}

describe('PartnerDialog — création', () => {
  it('sur-titre, titre, champs vides, aucun groupe coché, aide du nom', async () => {
    const { el, byId, radios, submit } = await setup();
    expect(el.textContent).toContain('Partenaires');
    expect(el.querySelector('h2')?.textContent).toContain(
      'Ajouter un partenaire',
    );
    expect(byId<HTMLInputElement>('name').value).toBe('');
    expect(byId<HTMLInputElement>('url').value).toBe('');
    expect(byId<HTMLInputElement>('url').type).toBe('url');
    expect(radios()).toHaveLength(2);
    expect(radios().some((r) => r.checked)).toBe(false);
    expect(el.textContent).toContain('Nos partenaires');
    expect(el.textContent).toContain('Les mentions spéciales');
    expect(el.textContent).toContain(
      "Décrit le logo aux lecteurs d'écran. Il n'est pas affiché sur le site.",
    );
    expect(el.textContent).toContain('PNG, JPEG, WebP ou SVG · 2 Mo au plus');
    expect(byId('logo-button').textContent).toContain('Choisir un logo');
    expect(byId('logo-placeholder')).toBeTruthy();
    expect(el.querySelector('[data-testid="preview"]')).toBeNull();
    expect(byId<HTMLInputElement>('logo-picker').accept).toBe(
      '.png,.jpg,.jpeg,.webp,.svg',
    );
    expect(submit().textContent).toContain('Enregistrer');
    expect(submit().disabled).toBe(true);
  });

  it('champs vides au départ : aucun message d’erreur avant la frappe', async () => {
    const { el } = await setup();
    expect(el.textContent).not.toContain('Donnez un nom au partenaire.');
    expect(el.textContent).not.toContain(URL_ERROR);
  });

  it('« Enregistrer » inactif jusqu’aux quatre valeurs', async () => {
    const { type, chooseGroup, pickLogo, submit } = await setup();
    await type('name', 'Ville de Pau');
    expect(submit().disabled).toBe(true);
    await type('url', 'https://www.pau.fr/accueil');
    expect(submit().disabled).toBe(true);
    await chooseGroup('Nos partenaires');
    expect(submit().disabled).toBe(true);
    await pickLogo(sizedFile('ville-de-pau.png'));
    expect(submit().disabled).toBe(false);
  });

  it('nom effacé : message sous le champ, bouton inactif', async () => {
    const { el, fillAll, type, submit } = await setup();
    await fillAll();
    await type('name', '   ');
    expect(el.textContent).toContain('Donnez un nom au partenaire.');
    expect(submit().disabled).toBe(true);
  });

  it('nom collé de 101 caractères : pas tronqué, « 100 caractères au plus. », bouton inactif', async () => {
    const { el, fillAll, type, byId, submit } = await setup();
    await fillAll();
    const long = 'a'.repeat(101);
    await type('name', long);
    expect(byId<HTMLInputElement>('name').hasAttribute('maxlength')).toBe(
      false,
    );
    expect(byId<HTMLInputElement>('name').value).toBe(long);
    expect(el.textContent).toContain('100 caractères au plus.');
    expect(el.textContent).not.toContain('Donnez un nom au partenaire.');
    expect(submit().disabled).toBe(true);
  });

  it('nom avec une tabulation : message du caractère de contrôle, bouton inactif', async () => {
    const { el, fillAll, type, submit } = await setup();
    await fillAll();
    await type('name', 'Ville\tde Pau');
    expect(el.textContent).toContain(CONTROL_ERROR);
    expect(el.textContent).not.toContain('Donnez un nom au partenaire.');
    expect(submit().disabled).toBe(true);
  });

  it('lien collé de 501 caractères : pas tronqué, « 500 caractères au plus. », bouton inactif', async () => {
    const { el, fillAll, type, byId, submit } = await setup();
    await fillAll();
    const long = 'https://www.pau.fr/' + 'a'.repeat(501 - 19);
    expect(long).toHaveLength(501);
    await type('url', long);
    expect(byId<HTMLInputElement>('url').hasAttribute('maxlength')).toBe(false);
    expect(byId<HTMLInputElement>('url').value).toBe(long);
    expect(el.textContent).toContain('500 caractères au plus.');
    expect(el.textContent).not.toContain(URL_ERROR);
    expect(submit().disabled).toBe(true);
  });

  for (const url of ['www.pau.fr', 'javascript:alert(1)']) {
    it(`lien « ${url} » : message et bouton inactif`, async () => {
      const { el, fillAll, type, submit } = await setup();
      await fillAll();
      await type('url', url);
      expect(el.textContent).toContain(URL_ERROR);
      expect(submit().disabled).toBe(true);
    });
  }

  it('logo choisi : aperçu du fichier, « Remplacer le logo », ligne du fichier', async () => {
    const { el, byId, pickLogo, type } = await setup();
    await type('name', 'Ville de Pau');
    await pickLogo(sizedFile('ville-de-pau.png', 29_000));
    expect(createObjectURL).toHaveBeenCalledOnce();
    const preview = byId<HTMLImageElement>('preview');
    expect(preview.getAttribute('src')).toBe('blob:preview-1');
    expect(preview.alt).toBe('Aperçu du logo de Ville de Pau');
    expect(el.querySelector('[data-testid="logo-placeholder"]')).toBeNull();
    expect(byId('logo-button').textContent).toContain('Remplacer le logo');
    expect(el.textContent).toContain('ville-de-pau.png · PNG · 29 ko');
  });

  for (const [file, message] of [
    [
      sizedFile('anime.gif'),
      'Format refusé. Formats admis : PNG, JPEG, WebP, SVG.',
    ],
    [sizedFile('logo-hd.png', 2_000_001), 'Ce fichier dépasse 2 Mo.'],
  ] as const) {
    it(`logo ${file.name} refusé : « ${message} », fichier non retenu`, async () => {
      const { el, byId, type, chooseGroup, pickLogo, submit } = await setup();
      await type('name', 'Ville de Pau');
      await type('url', 'https://www.pau.fr/accueil');
      await chooseGroup('Nos partenaires');
      await pickLogo(file);
      expect(byId('logo-error').textContent).toContain(message);
      expect(createObjectURL).not.toHaveBeenCalled();
      expect(el.querySelector('[data-testid="preview"]')).toBeNull();
      expect(submit().disabled).toBe(true);
    });
  }

  it('logo refusé après un logo admis : l’aperçu garde le logo précédent', async () => {
    const { byId, pickLogo } = await setup();
    await pickLogo(sizedFile('ville-de-pau.png'));
    await pickLogo(sizedFile('anime.gif'));
    expect(byId<HTMLImageElement>('preview').getAttribute('src')).toBe(
      'blob:preview-1',
    );
    expect(revokeObjectURL).not.toHaveBeenCalled();
  });

  it('nouveau logo admis : l’aperçu précédent est révoqué, le message effacé', async () => {
    const { el, byId, pickLogo } = await setup();
    await pickLogo(sizedFile('anime.gif'));
    await pickLogo(sizedFile('ville-de-pau.png'));
    expect(el.querySelector('[data-testid="logo-error"]')).toBeNull();
    await pickLogo(sizedFile('ville-de-pau.svg'));
    expect(revokeObjectURL).toHaveBeenCalledWith('blob:preview-1');
    expect(byId<HTMLImageElement>('preview').getAttribute('src')).toBe(
      'blob:preview-2',
    );
  });

  it('fermeture : l’aperçu du fichier choisi est révoqué', async () => {
    const { fixture, pickLogo } = await setup();
    await pickLogo(sizedFile('ville-de-pau.png'));
    fixture.destroy();
    expect(revokeObjectURL).toHaveBeenCalledWith('blob:preview-1');
  });

  it('enregistrement : POST multipart des valeurs normalisées, puis fermeture avec true', async () => {
    const { fillAll, type, submit, settle, httpMock, close } = await setup();
    await fillAll();
    await type('name', '  Ville de Pau  ');
    submit().click();
    await settle();

    const req = httpMock.expectOne('/api/partners');
    expect(req.request.method).toBe('POST');
    const body = req.request.body as FormData;
    expect(body.get('name')).toBe('Ville de Pau');
    expect(body.get('url')).toBe('https://www.pau.fr/accueil');
    expect(body.get('group')).toBe('partners');
    expect((body.get('logo') as File).name).toBe('ville-de-pau.png');
    expect(close).not.toHaveBeenCalled();
    req.flush(
      { partner: { ...PARTNER, id: 'p-9' } },
      { status: 201, statusText: 'Created' },
    );
    await settle();
    expect(close).toHaveBeenCalledWith(true);
  });

  it('pendant l’envoi : « Envoi en cours… », boutons inactifs, champs figés, fermeture bloquée', async () => {
    const { fillAll, submit, settle, byId, radios, httpMock, ref } =
      await setup();
    await fillAll();
    submit().click();
    await settle();
    expect(submit().textContent).toContain('Envoi en cours…');
    expect(submit().disabled).toBe(true);
    expect(byId<HTMLButtonElement>('cancel').disabled).toBe(true);
    expect(byId<HTMLButtonElement>('dialog-close').disabled).toBe(true);
    expect(byId<HTMLButtonElement>('logo-button').disabled).toBe(true);
    expect(byId<HTMLInputElement>('name').disabled).toBe(true);
    expect(byId<HTMLInputElement>('url').disabled).toBe(true);
    expect(radios().every((r) => r.disabled)).toBe(true);
    expect(ref.disableClose).toBe(true);
    httpMock
      .expectOne('/api/partners')
      .flush({ partner: PARTNER }, { status: 201, statusText: 'Created' });
  });

  it('échec serveur : bandeau d’alerte, dialogue ouvert, saisie conservée', async () => {
    const {
      el,
      fillAll,
      pickLogo,
      submit,
      settle,
      byId,
      httpMock,
      close,
      ref,
    } = await setup();
    await fillAll();
    await pickLogo(sizedFile('logo.svg'));
    submit().click();
    await settle();
    httpMock.expectOne('/api/partners').flush(
      {
        error: {
          code: PARTNERS_ERROR_CODES.LOGO_CONTENT_REJECTED,
          message: 'x',
        },
      },
      { status: 400, statusText: 'Bad Request' },
    );
    await settle();
    expect(byId('alert').getAttribute('role')).toBe('alert');
    expect(byId('alert').textContent).toContain(
      "Ce fichier n'est pas une image SVG valide.",
    );
    expect(close).not.toHaveBeenCalled();
    expect(byId<HTMLInputElement>('name').value).toBe('Ville de Pau');
    expect(byId<HTMLInputElement>('name').disabled).toBe(false);
    expect(submit().textContent).toContain('Enregistrer');
    expect(submit().disabled).toBe(false);
    expect(ref.disableClose).toBe(false);
    expect(el.querySelector('[data-testid="preview"]')).toBeTruthy();
  });

  it('« Annuler » : fermeture avec false, sans appel', async () => {
    const { byId, settle, close } = await setup();
    byId<HTMLButtonElement>('cancel').click();
    await settle();
    expect(close).toHaveBeenCalledWith(false);
  });

  it('la croix ferme avec false, comme « Annuler »', async () => {
    const { byId, settle, close } = await setup();
    byId<HTMLButtonElement>('dialog-close').click();
    await settle();
    expect(close).toHaveBeenCalledWith(false);
  });
});

describe('PartnerDialog — modification', () => {
  it('titre, champs préremplis, groupe coché, aperçu du logo actuel', async () => {
    const { el, byId, radios, submit } = await setup({ partner: PARTNER });
    expect(el.querySelector('h2')?.textContent).toContain(
      'Modifier le partenaire',
    );
    expect(byId<HTMLInputElement>('name').value).toBe('Totem');
    expect(byId<HTMLInputElement>('url').value).toBe(
      'https://www.totem-vision.com',
    );
    const checked = radios().filter((r) => r.checked);
    expect(checked).toHaveLength(1);
    expect(checked[0].closest('label')?.textContent).toContain(
      'Les mentions spéciales',
    );
    const preview = byId<HTMLImageElement>('preview');
    expect(preview.getAttribute('src')).toBe(
      '/api/public/partners/logos/p-5.png',
    );
    expect(preview.alt).toBe('Aperçu du logo de Totem');
    expect(el.textContent).toContain('Logo actuel · PNG');
    expect(byId('logo-button').textContent).toContain('Remplacer le logo');
    expect(submit().disabled).toBe(false);
  });

  it('enregistrement sans nouveau logo : PUT sans partie logo, puis fermeture avec true', async () => {
    const { type, chooseGroup, submit, settle, httpMock, close } = await setup({
      partner: PARTNER,
    });
    await type('name', 'Totem Vision');
    await chooseGroup('Nos partenaires');
    submit().click();
    await settle();

    const req = httpMock.expectOne('/api/partners/p-5');
    expect(req.request.method).toBe('PUT');
    const body = req.request.body as FormData;
    expect(body.get('name')).toBe('Totem Vision');
    expect(body.get('url')).toBe('https://www.totem-vision.com');
    expect(body.get('group')).toBe('partners');
    expect(body.has('logo')).toBe(false);
    req.flush({ partner: { ...PARTNER, name: 'Totem Vision' } });
    await settle();
    expect(close).toHaveBeenCalledWith(true);
  });

  it('nouveau logo : aperçu du fichier, envoyé avec le PUT', async () => {
    const { byId, pickLogo, submit, settle, httpMock } = await setup({
      partner: PARTNER,
    });
    await pickLogo(sizedFile('totem.svg'));
    expect(byId<HTMLImageElement>('preview').getAttribute('src')).toBe(
      'blob:preview-1',
    );
    submit().click();
    await settle();
    const req = httpMock.expectOne('/api/partners/p-5');
    expect(((req.request.body as FormData).get('logo') as File).name).toBe(
      'totem.svg',
    );
    req.flush({ partner: PARTNER });
  });

  it('logo refusé : l’aperçu garde le logo actuel', async () => {
    const { byId, pickLogo, submit } = await setup({ partner: PARTNER });
    await pickLogo(sizedFile('logo-hd.png', 3_800_000));
    expect(byId('logo-error').textContent).toContain(
      'Ce fichier dépasse 2 Mo.',
    );
    expect(byId<HTMLImageElement>('preview').getAttribute('src')).toBe(
      '/api/public/partners/logos/p-5.png',
    );
    expect(submit().disabled).toBe(false);
  });

  it('partenaire supprimé entre-temps : bandeau « Ce partenaire n’existe plus. »', async () => {
    const { byId, submit, settle, httpMock, close } = await setup({
      partner: PARTNER,
    });
    submit().click();
    await settle();
    httpMock
      .expectOne('/api/partners/p-5')
      .flush(
        { error: { code: PARTNERS_ERROR_CODES.NOT_FOUND, message: 'x' } },
        { status: 404, statusText: 'Not Found' },
      );
    await settle();
    expect(byId('alert').textContent).toContain("Ce partenaire n'existe plus.");
    expect(close).not.toHaveBeenCalled();
  });
});

describe('PartnerDialog — liste périmée', () => {
  const refuse = (code: string, status: number) => ({
    body: { error: { code, message: 'x' } },
    init: { status, statusText: 'Refused' },
  });

  for (const [code, status] of [
    [PARTNERS_ERROR_CODES.NOT_FOUND, 404],
    [PARTNERS_ERROR_CODES.LIMIT_REACHED, 409],
  ] as const) {
    it(`refus ${code} : la page est prévenue que sa liste est périmée`, async () => {
      const onStale = vi.fn();
      const { submit, settle, httpMock } = await setup({
        partner: PARTNER,
        onStale,
      });
      submit().click();
      await settle();
      const { body, init } = refuse(code, status);
      httpMock.expectOne('/api/partners/p-5').flush(body, init);
      await settle();
      expect(onStale).toHaveBeenCalledTimes(1);
    });
  }

  it('autre refus : la liste n’est pas déclarée périmée', async () => {
    const onStale = vi.fn();
    const { submit, settle, httpMock } = await setup({
      partner: PARTNER,
      onStale,
    });
    submit().click();
    await settle();
    const { body, init } = refuse(PARTNERS_ERROR_CODES.VALIDATION_ERROR, 400);
    httpMock.expectOne('/api/partners/p-5').flush(body, init);
    await settle();
    expect(onStale).not.toHaveBeenCalled();
  });
});
