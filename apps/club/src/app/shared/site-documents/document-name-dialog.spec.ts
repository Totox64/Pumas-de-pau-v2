import { TestBed } from '@angular/core/testing';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { Subject, of, throwError, type Observable } from 'rxjs';
import { vi } from 'vitest';
import {
  DocumentNameDialog,
  type DocumentNameDialogData,
} from './document-name-dialog';

/** The element matching `selector`; fails the test when it is missing. */
function find<T extends Element>(root: ParentNode, selector: string): T {
  const found = root.querySelector<T>(selector);
  if (!found) throw new Error(`Élément introuvable : ${selector}`);
  return found;
}

function sizedFile(name: string, size = 1_200_000): File {
  const file = new File(['x'], name);
  Object.defineProperty(file, 'size', { value: size });
  return file;
}

async function setup(overrides: Partial<DocumentNameDialogData> = {}) {
  const close = vi.fn();
  const ref = { close, disableClose: false };
  const submit = vi.fn((label: string, file?: File): Observable<unknown> =>
    of({ label, file }),
  );
  const data: DocumentNameDialogData = {
    mode: 'add',
    kicker: 'Documents d’inscription',
    hint: 'Le visiteur lit ce nom sur la page Inscription.',
    initialLabel: 'bulletin_adhesion_2027_v3',
    file: sizedFile('bulletin_adhesion_2027_v3.pdf'),
    submit,
    failureMessage: () => 'Ce fichier dépasse 10 Mo.',
    ...overrides,
  };
  TestBed.configureTestingModule({
    imports: [DocumentNameDialog],
    providers: [
      provideNoopAnimations(),
      { provide: MAT_DIALOG_DATA, useValue: data },
      { provide: MatDialogRef, useValue: ref },
    ],
  });
  const fixture = TestBed.createComponent(DocumentNameDialog);
  fixture.detectChanges();
  await fixture.whenStable();
  const el = fixture.nativeElement as HTMLElement;
  const input = () => find<HTMLInputElement>(el, '[data-testid="label"]');
  const button = (id: string) =>
    find<HTMLButtonElement>(el, `[data-testid="${id}"]`);
  const type = async (value: string) => {
    input().value = value;
    input().dispatchEvent(new Event('input'));
    fixture.detectChanges();
    await fixture.whenStable();
  };
  const click = async (id: string) => {
    button(id).click();
    fixture.detectChanges();
    await fixture.whenStable();
  };
  return { fixture, el, input, button, type, click, close, ref, submit };
}

describe('DocumentNameDialog — ajout', () => {
  it('le champ du nom garde le focus initial', async () => {
    const { input } = await setup();
    expect(input().hasAttribute('cdkfocusinitial')).toBe(true);
  });

  it('la croix ferme avec false', async () => {
    const { click, close } = await setup();
    await click('dialog-close');
    expect(close).toHaveBeenCalledWith(false);
  });

  it('titre, sur-titre, fichier choisi et champ prérempli', async () => {
    const { el, input, button } = await setup();
    expect(el.querySelector('h2')?.textContent).toContain(
      'Ajouter un document',
    );
    expect(el.textContent).toContain('Documents d’inscription');
    expect(el.textContent).toContain('bulletin_adhesion_2027_v3.pdf');
    expect(el.textContent).toContain('PDF · 1,2 Mo');
    expect(button('change').textContent).toContain('Changer');
    expect(input().value).toBe('bulletin_adhesion_2027_v3');
    expect(el.textContent).toContain(
      'Le visiteur lit ce nom sur la page Inscription.',
    );
    expect(button('submit').textContent).toContain('Envoyer');
    expect(button('submit').disabled).toBe(false);
  });

  it('nom en erreur : message sous le champ, bouton inactif', async () => {
    const { el, type, button } = await setup();
    await type('   ');
    expect(el.textContent).toContain('Donnez un nom au document.');
    expect(button('submit').disabled).toBe(true);
    await type('a/b');
    expect(el.textContent).toContain(
      'Le nom ne peut contenir ni « / » ni « \\ », ni commencer par un point.',
    );
    expect(button('submit').disabled).toBe(true);
    await type('Bulletin');
    expect(button('submit').disabled).toBe(false);
  });

  it('envoi : nom normalisé et fichier, puis fermeture avec true', async () => {
    const { type, click, submit, close } = await setup();
    await type('  Bulletin d’adhésion 2027  ');
    await click('submit');
    expect(submit).toHaveBeenCalledOnce();
    expect(submit.mock.calls[0][0]).toBe('Bulletin d’adhésion 2027');
    expect(submit.mock.calls[0][1]?.name).toBe('bulletin_adhesion_2027_v3.pdf');
    expect(close).toHaveBeenCalledWith(true);
  });

  it('pendant l’envoi : « Envoi en cours… », boutons inactifs, champ figé, fermeture bloquée', async () => {
    const pending = new Subject<unknown>();
    const { fixture, button, input, click, ref, close } = await setup({
      submit: () => pending,
    });
    await click('submit');
    expect(button('submit').textContent).toContain('Envoi en cours…');
    expect(button('submit').disabled).toBe(true);
    expect(button('cancel').disabled).toBe(true);
    expect(button('change').disabled).toBe(true);
    expect(button('dialog-close').disabled).toBe(true);
    expect(input().disabled).toBe(true);
    expect(ref.disableClose).toBe(true);

    pending.next({});
    pending.complete();
    fixture.detectChanges();
    expect(close).toHaveBeenCalledWith(true);
  });

  it('échec : bandeau d’alerte, dialogue ouvert, saisie conservée', async () => {
    const { el, type, click, close, input, button, ref } = await setup({
      submit: () => throwError(() => new Error('413')),
    });
    await type('Mon bulletin');
    await click('submit');
    const alert = el.querySelector('[role="alert"]');
    expect(alert?.textContent).toContain('Ce fichier dépasse 10 Mo.');
    expect(close).not.toHaveBeenCalled();
    expect(input().value).toBe('Mon bulletin');
    expect(input().disabled).toBe(false);
    expect(button('submit').textContent).toContain('Envoyer');
    expect(button('submit').disabled).toBe(false);
    expect(ref.disableClose).toBe(false);
  });

  it('« Changer » : un fichier non admis est refusé et le fichier choisi reste', async () => {
    const { fixture, el, input } = await setup();
    const picker = find<HTMLInputElement>(el, 'input[type="file"]');
    expect(picker.accept).toBe('.pdf,.zip,.docx,.odt');
    Object.defineProperty(picker, 'files', {
      value: [sizedFile('notes.txt')],
      configurable: true,
    });
    picker.dispatchEvent(new Event('change'));
    fixture.detectChanges();
    await fixture.whenStable();
    expect(el.querySelector('[role="alert"]')?.textContent).toContain(
      'Type de fichier refusé. Formats admis : PDF, ZIP, DOCX, ODT.',
    );
    expect(el.textContent).toContain('bulletin_adhesion_2027_v3.pdf');
    expect(input().value).toBe('bulletin_adhesion_2027_v3');
  });

  it('« Changer » : un nouveau fichier admis remplace le bloc et le nom non retouché', async () => {
    const { fixture, el, input, click, submit } = await setup();
    const picker = find<HTMLInputElement>(el, 'input[type="file"]');
    Object.defineProperty(picker, 'files', {
      value: [sizedFile('Charte du club.docx', 420_000)],
      configurable: true,
    });
    picker.dispatchEvent(new Event('change'));
    fixture.detectChanges();
    await fixture.whenStable();
    expect(el.textContent).toContain('Charte du club.docx');
    expect(el.textContent).toContain('DOCX · 420 ko');
    expect(input().value).toBe('Charte du club');
    await click('submit');
    expect(submit.mock.calls[0][1]?.name).toBe('Charte du club.docx');
  });
});

describe('DocumentNameDialog — renommage', () => {
  it('titre, bouton « Renommer », sans bloc de fichier ; envoi du nom seul', async () => {
    const { el, button, type, click, submit, close } = await setup({
      mode: 'rename',
      initialLabel: 'Charte du club',
      file: undefined,
    });
    expect(el.querySelector('h2')?.textContent).toContain(
      'Renommer le document',
    );
    expect(el.querySelector('[data-testid="change"]')).toBeNull();
    expect(el.querySelector('input[type="file"]')).toBeNull();
    expect(button('submit').textContent).toContain('Renommer');
    await type('Charte du club 2027');
    await click('submit');
    expect(submit).toHaveBeenCalledWith('Charte du club 2027', undefined);
    expect(close).toHaveBeenCalledWith(true);
  });
});
