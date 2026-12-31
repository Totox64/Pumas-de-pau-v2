import { HttpEventType, provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { vi } from 'vitest';
import {
  KanbanFormDialog,
  type KanbanFormDialogData,
} from './kanban-form-dialog';
import { CAMILLE, detail } from './testing';

const CREATE = '/api/kanban/tickets';
const UPLOAD = '/api/kanban/tickets/t9/files';
const CREATED = detail({ id: 't9', title: 'Buts' });
const TYPE_REFUSAL =
  'Type de fichier refusé. Formats admis : JPEG, PNG, PDF, DOCX, ODT, XLSX, ODS, CSV, ZIP.';

function fileOf(name: string, size = 2_400_000): File {
  const file = new File(['x'], name);
  Object.defineProperty(file, 'size', { value: size });
  return file;
}

const failure = (code: string, status: number) =>
  [{ error: { code, message: 'x' } }, { status, statusText: 'Error' }] as const;

function setup(ticket: KanbanFormDialogData['ticket'] = null) {
  const ref = { close: vi.fn(), disableClose: false };
  TestBed.configureTestingModule({
    imports: [KanbanFormDialog],
    providers: [
      provideHttpClient(),
      provideHttpClientTesting(),
      provideNoopAnimations(),
      {
        provide: MAT_DIALOG_DATA,
        useValue: {
          ticket,
          members: [CAMILLE],
          selfId: CAMILLE.userId,
        } satisfies KanbanFormDialogData,
      },
      { provide: MatDialogRef, useValue: ref },
    ],
  });
  const fixture = TestBed.createComponent(KanbanFormDialog);
  fixture.detectChanges();
  const el = fixture.nativeElement as HTMLElement;
  const http = TestBed.inject(HttpTestingController);
  const text = (node: Element | null | undefined) =>
    node?.textContent?.replace(/\s+/g, ' ').trim();
  const settle = async () => {
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  };
  const title = (value: string) => {
    const input = el.querySelector('[data-testid="title"]') as HTMLInputElement;
    input.value = value;
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();
  };
  const picker = () =>
    el.querySelector('input[type="file"]') as HTMLInputElement | null;
  const choose = (...files: File[]) => {
    const input = picker() as HTMLInputElement;
    Object.defineProperty(input, 'files', {
      value: files,
      configurable: true,
    });
    input.dispatchEvent(new Event('change'));
    fixture.detectChanges();
  };
  const rows = () =>
    [...el.querySelectorAll('app-kanban-form-files li')].map((li) => text(li));
  const button = (name: string) =>
    el.querySelector<HTMLButtonElement>(`[data-testid="${name}"]`);
  const save = () => {
    button('save')?.click();
    fixture.detectChanges();
  };
  const blocked = () => text(el.querySelector('.kanban-form-files__blocked'));
  const remove = (name: string) => {
    el.querySelector<HTMLElement>(`[aria-label="Retirer ${name}"]`)?.click();
    fixture.detectChanges();
  };
  return {
    fixture,
    el,
    http,
    ref,
    text,
    settle,
    title,
    picker,
    choose,
    rows,
    button,
    save,
    blocked,
    remove,
  };
}

describe('KanbanFormDialog — fichiers à la création', () => {
  afterEach(() => TestBed.inject(HttpTestingController).verify());

  it('propose d’en choisir plusieurs, à la création seulement', () => {
    const { picker } = setup();
    expect(picker()?.multiple).toBe(true);
    TestBed.resetTestingModule();
    expect(setup(CREATED).picker()).toBeNull();
  });

  it('liste les fichiers choisis avec leur type et leur taille', () => {
    const { choose, rows } = setup();
    choose(fileOf('Plan.pdf'));
    choose(fileOf('Photos.zip', 28_000_000));
    expect(rows()).toHaveLength(2);
    expect(rows()[0]).toContain('PDF · 2,4 Mo');
    expect(rows()[1]).toContain('ZIP · 28,0 Mo');
  });

  it.each([
    [[fileOf('film.mov')], 'Retirez le fichier refusé pour créer le ticket.'],
    [
      [fileOf('film.mov'), fileOf('gros.zip', 72_000_000)],
      'Retirez les fichiers refusés pour créer le ticket.',
    ],
  ])('bloque la création tant qu’un fichier refusé reste', (files, message) => {
    const { title, choose, save, blocked, rows, http } = setup();
    title('Buts');
    choose(...files);
    expect(rows()[0]).toContain(TYPE_REFUSAL);
    expect(blocked()).toBeUndefined();
    save();
    expect(blocked()).toBe(message);
    http.expectNone(CREATE);
  });

  it('crée le ticket une fois le fichier refusé retiré, sans jamais l’envoyer', () => {
    const { title, choose, save, remove, blocked, http, ref } = setup();
    title('Buts');
    choose(fileOf('gros.zip', 72_000_000));
    save();
    remove('gros.zip');
    expect(blocked()).toBeUndefined();
    save();
    http.expectOne(CREATE).flush({ ticket: CREATED });
    http.expectNone(UPLOAD);
    expect(ref.close).toHaveBeenCalledWith(CREATED);
  });

  it('met le focus sur le fichier refusé, puis sur le bouton après son retrait', async () => {
    const { title, choose, save, remove, button, el, settle } = setup();
    title('Buts');
    choose(fileOf('Plan.pdf'), fileOf('film.mov'));
    save();
    await settle();
    expect(document.activeElement).toBe(
      el.querySelector('[aria-label="Retirer film.mov"]'),
    );
    remove('film.mov');
    await settle();
    expect(document.activeElement).toBe(button('attach'));
  });

  it('envoie les fichiers un par un après la création, en bloquant tout', async () => {
    const { title, choose, save, rows, button, picker, http, ref, settle } =
      setup();
    title('Buts');
    choose(fileOf('Plan.pdf'), fileOf('Photos.zip'));
    save();
    http.expectNone(UPLOAD);
    http.expectOne(CREATE).flush({ ticket: CREATED });
    const first = http.expectOne(UPLOAD);
    expect((first.request.body as FormData).get('file')).toHaveProperty(
      'name',
      'Plan.pdf',
    );
    first.event({ type: HttpEventType.UploadProgress, loaded: 1, total: 2 });
    await settle();
    expect(rows()[0]).toContain('Envoi en cours, 50 %');
    expect(rows()[1]).toContain('En attente');
    expect(button('cancel')?.disabled).toBe(true);
    expect(button('dialog-close')?.disabled).toBe(true);
    expect(button('attach')?.disabled).toBe(true);
    expect(picker()).not.toBeNull();
    expect(ref.disableClose).toBe(true);
    first.flush({ ticket: { ...CREATED, fileCount: 1 } });
    await settle();
    expect(rows()[0]).toContain('Envoyé');
    const second = http.expectOne(UPLOAD);
    expect(ref.close).not.toHaveBeenCalled();
    second.flush({ ticket: { ...CREATED, fileCount: 2 } });
    expect(ref.close).toHaveBeenCalledWith({ ...CREATED, fileCount: 2 });
  });

  it.each([
    ['STORAGE_FULL', 409, 'full'],
    ['STORAGE_UNAVAILABLE', 502, 'failed'],
    ['KANBAN_FILE_CONTENT_REJECTED', 400, 'content'],
  ])(
    'continue après le refus %s et nomme le fichier manquant',
    (code, status, reason) => {
      const { title, choose, save, http, ref } = setup();
      title('Buts');
      choose(fileOf('Photos.zip'), fileOf('Plan.pdf'));
      save();
      http.expectOne(CREATE).flush({ ticket: CREATED });
      http.expectOne(UPLOAD).flush(...failure(code, status));
      http.expectOne(UPLOAD).flush({ ticket: { ...CREATED, fileCount: 1 } });
      expect(ref.close).toHaveBeenCalledWith({
        ...CREATED,
        fileCount: 1,
        missingFiles: [{ name: 'Photos.zip', reason }],
      });
    },
  );

  it('n’envoie rien et garde la sélection quand la création échoue', () => {
    const { title, choose, save, rows, http, ref } = setup();
    title('Buts');
    choose(fileOf('Plan.pdf'));
    save();
    http.expectOne(CREATE).flush(null, { status: 500, statusText: 'Error' });
    http.expectNone(UPLOAD);
    expect(rows()).toHaveLength(1);
    expect(ref.close).not.toHaveBeenCalled();
  });
});
