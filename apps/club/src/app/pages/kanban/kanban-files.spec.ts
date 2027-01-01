import { OverlayContainer } from '@angular/cdk/overlay';
import { HttpEventType, provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import {
  MAT_DIALOG_DATA,
  MatDialog,
  MatDialogRef,
} from '@angular/material/dialog';
import { MatTooltip } from '@angular/material/tooltip';
import { By } from '@angular/platform-browser';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { EMPTY, lastValueFrom } from 'rxjs';
import { vi } from 'vitest';
import type {
  KanbanFileDto,
  KanbanTicketDetailDto,
} from '@pumas/shared-contracts';
import type { ConfirmDialogData } from '../../shared/dialog/confirm-dialog';
import { dialogRef, type OpenDialog } from '../../shared/dialog/testing';
import { SnackService } from '../../shared/snack-bar/snack.service';
import {
  KanbanTicketDialog,
  type KanbanTicketDialogData,
} from './kanban-ticket-dialog';
import { CAMILLE, detail } from './testing';

const FILES: readonly KanbanFileDto[] = [
  { id: 'f1', fileName: 'Devis.pdf', format: 'pdf', sizeBytes: 310_000 },
  { id: 'f2', fileName: 'Photos.zip', format: 'zip', sizeBytes: 46_000_000 },
];
const TICKET = detail({ id: 't1', files: FILES });
const URL = '/api/kanban/tickets/t1';
const UPLOAD = `${URL}/files`;

function fileOf(name: string, size = 10): File {
  const file = new File(['x'], name);
  Object.defineProperty(file, 'size', { value: size });
  return file;
}

function setup(
  ticket: KanbanTicketDetailDto = TICKET,
  options: { opened?: unknown } = {},
) {
  const ref = { close: vi.fn(), disableClose: false };
  TestBed.configureTestingModule({
    imports: [KanbanTicketDialog],
    providers: [
      provideHttpClient(),
      provideHttpClientTesting(),
      provideNoopAnimations(),
      {
        provide: MAT_DIALOG_DATA,
        useValue: {
          ticket,
          members: signal([CAMILLE]),
          selfId: CAMILLE.userId,
          limitBytes: signal(1_000_000_000),
        } satisfies KanbanTicketDialogData,
      },
      { provide: MatDialogRef, useValue: ref },
    ],
  });
  const open = vi
    .fn<OpenDialog<ConfirmDialogData>>()
    .mockReturnValue(dialogRef(options.opened));
  vi.spyOn(TestBed.inject(MatDialog), 'open').mockImplementation(
    open as unknown as MatDialog['open'],
  );
  const snack = vi
    .spyOn(TestBed.inject(SnackService), 'show')
    .mockReturnValue(EMPTY);
  const fixture = TestBed.createComponent(KanbanTicketDialog);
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
  const section = () => el.querySelector<HTMLElement>('app-kanban-files');
  const rows = () =>
    [...(section()?.querySelectorAll('li') ?? [])].map((li) => text(li));
  const attach = () =>
    section()?.querySelector<HTMLButtonElement>('[data-testid="attach"]');
  const picker = () =>
    section()?.querySelector('input[type="file"]') as HTMLInputElement;
  const choose = (file: File) => {
    const input = picker();
    Object.defineProperty(input, 'files', {
      value: [file],
      configurable: true,
    });
    input.dispatchEvent(new Event('change'));
    fixture.detectChanges();
  };
  // Untouched but trimmed: the non-breaking spaces are part of the texts.
  const error = () =>
    section()?.querySelector('[role="alert"]')?.textContent?.trim();
  const said = () => snack.mock.calls.map(([s]) => s.message);
  return {
    fixture,
    el,
    http,
    ref,
    open,
    said,
    text,
    settle,
    section,
    rows,
    attach,
    picker,
    choose,
    error,
  };
}

const failure = (code: string, status: number) =>
  [{ error: { code, message: 'x' } }, { status, statusText: 'Error' }] as const;

describe('KanbanFiles', () => {
  afterEach(() => TestBed.inject(HttpTestingController).verify());

  it('liste les fichiers avec leur type, leur taille et un lien sans extension', () => {
    const { section, rows, text } = setup();
    expect(text(section()?.querySelector('h3'))).toBe('Fichiers 2');
    expect(rows()[0]).toContain('Devis.pdfPDF · 310 ko');
    expect(rows()[1]).toContain('Photos.zipZIP · 46,0 Mo');
    const link = section()?.querySelector('a');
    expect(link?.getAttribute('href')).toBe(`${URL}/files/f1`);
    expect(
      [...(section()?.querySelectorAll('li mat-icon') ?? [])].map((i) =>
        text(i),
      ),
    ).toEqual(['picture_as_pdf', 'close', 'archive', 'close']);
  });

  it('dit « Aucun fichier. »', () => {
    const { section, text } = setup(detail({ id: 't1' }));
    expect(text(section())).toContain('Aucun fichier.');
  });

  it('propose les seuls types admis, un fichier à la fois', () => {
    const { picker } = setup();
    expect(picker().accept).toBe(
      '.jpg,.jpeg,.png,.pdf,.docx,.odt,.xlsx,.ods,.csv,.zip',
    );
    expect(picker().multiple).toBe(false);
  });

  it.each([
    [fileOf('gros.pdf', 50_000_001), 'Ce fichier dépasse 50\u00a0Mo.'],
    [
      fileOf('film.mov'),
      'Type de fichier refusé. Formats admis : JPEG, PNG, PDF, DOCX, ODT, XLSX, ODS, CSV, ZIP.',
    ],
    [fileOf('vide.pdf', 0), 'Ce fichier est vide.'],
  ])('refuse %s sans appel réseau', (file, message) => {
    const { choose, error, http } = setup();
    choose(file);
    expect(error()).toBe(message);
    http.expectNone(UPLOAD);
  });

  it('envoie, montre la progression, bloque la fermeture puis montre le fichier', async () => {
    const { choose, http, rows, attach, ref, section, settle } = setup();
    choose(fileOf('Statuts.pdf'));
    const request = http.expectOne(UPLOAD);
    expect(ref.disableClose || (await settle(), ref.disableClose)).toBe(true);
    request.event({ type: HttpEventType.UploadProgress, loaded: 6, total: 10 });
    await settle();
    expect(rows()[2]).toContain('Statuts.pdfEnvoi en cours, 60 %');
    expect(
      section()
        ?.querySelector('[role="progressbar"]')
        ?.getAttribute('aria-valuenow'),
    ).toBe('60');
    expect(attach()?.getAttribute('aria-disabled')).toBe('true');
    const added: KanbanFileDto = {
      id: 'f3',
      fileName: 'Statuts.pdf',
      format: 'pdf',
      sizeBytes: 10,
    };
    const saved = { ...TICKET, files: [...FILES, added] };
    request.flush({ ticket: saved });
    // Read again behind the changes still pending.
    http.expectOne(URL).flush({ ticket: saved });
    await settle();
    expect(rows()).toHaveLength(3);
    expect(section()?.querySelector('[role="progressbar"]')).toBeNull();
    expect(ref.disableClose).toBe(false);
    expect(attach()?.getAttribute('aria-disabled')).toBeNull();
  });

  it('n’attend pas l’envoi pour enregistrer un autre changement', async () => {
    const { choose, http, el, settle } = setup();
    choose(fileOf('Statuts.pdf'));
    const upload = http.expectOne(UPLOAD);
    el.querySelector<HTMLElement>('[data-testid="status"]')?.click();
    await settle();
    [
      ...TestBed.inject(OverlayContainer)
        .getContainerElement()
        .querySelectorAll<HTMLElement>('mat-option'),
    ]
      .at(-1)
      ?.click();
    await settle();
    http
      .expectOne(`${URL}/status`)
      .flush({ ticket: { ...TICKET, status: 'blocked' } });
    upload.flush({ ticket: TICKET });
    http.expectOne(URL).flush({ ticket: { ...TICKET, status: 'blocked' } });
  });

  it.each([
    [
      'STORAGE_FULL',
      409,
      'Espace plein : ce fichier ferait dépasser 1\u00a0Go. Retirez un fichier joint, sur ce ticket ou un autre, pour en ajouter un.',
    ],
    [
      'KANBAN_FILE_CONTENT_REJECTED',
      400,
      'Le contenu du fichier ne correspond pas à son type.',
    ],
    ['KANBAN_FILE_TOO_LARGE', 413, 'Ce fichier dépasse 50\u00a0Mo.'],
    ['STORAGE_UNAVAILABLE', 502, 'L’envoi a échoué. Réessayez.'],
  ])('explique le refus %s', async (code, status, message) => {
    const { choose, http, error, rows, ref, settle } = setup();
    choose(fileOf('Statuts.pdf'));
    http.expectOne(UPLOAD).flush(...failure(code, status));
    await settle();
    expect(error()).toBe(message);
    expect(rows()).toHaveLength(2);
    expect(ref.disableClose).toBe(false);
  });

  it('relit le ticket passé « Terminé » pendant l’envoi', async () => {
    const { choose, http, attach, settle } = setup();
    choose(fileOf('Statuts.pdf'));
    http.expectOne(UPLOAD).flush(...failure('KANBAN_TICKET_DONE', 409));
    http.expectOne(URL).flush({ ticket: { ...TICKET, status: 'done' } });
    await settle();
    expect(attach()?.getAttribute('aria-disabled')).toBe('true');
  });

  it('se ferme quand le ticket a disparu pendant l’envoi', async () => {
    const { choose, http, ref, said, settle } = setup();
    choose(fileOf('Statuts.pdf'));
    http.expectOne(UPLOAD).flush(...failure('KANBAN_TICKET_NOT_FOUND', 404));
    await settle();
    expect(ref.close).toHaveBeenCalled();
    expect(said()).toEqual(['Ce ticket n’existe plus.']);
  });

  it('sur un ticket « Terminé », grise « Joindre un fichier » et donne la raison', async () => {
    const { fixture, attach, picker, settle, rows } = setup(
      detail({ id: 't1', status: 'done', files: FILES }),
    );
    const click = vi.spyOn(picker(), 'click');
    expect(attach()?.getAttribute('aria-disabled')).toBe('true');
    const tooltip = fixture.debugElement
      .query(By.css('[data-testid="attach"]'))
      .injector.get(MatTooltip);
    expect(tooltip.message).toBe(
      'Ticket terminé : changez-le de colonne pour joindre un fichier.',
    );
    const show = vi.spyOn(tooltip, 'show');
    attach()?.click();
    await settle();
    expect(show).toHaveBeenCalled();
    expect(click).not.toHaveBeenCalled();
    // Existing files stay downloadable and removable.
    expect(rows()).toHaveLength(2);
    expect(
      fixture.nativeElement.querySelector('[aria-label="Retirer Devis.pdf"]'),
    ).not.toBeNull();
  });

  it('retire un fichier après confirmation et le dit', async () => {
    const { el, open, http, said, rows, settle } = setup(TICKET, {
      opened: true,
    });
    el.querySelector<HTMLElement>('[aria-label="Retirer Devis.pdf"]')?.click();
    const data = open.mock.calls[0][1].data;
    expect(data).toMatchObject({
      tone: 'danger',
      title: 'Retirer le fichier ?',
      detail: { heading: 'Devis.pdf' },
      paragraphs: ['Le fichier est supprimé définitivement.'],
      confirmLabel: 'Retirer',
    });
    http.expectNone(`${URL}/files/f1`);
    const removal = lastValueFrom(data.action?.('') ?? EMPTY, {
      defaultValue: null,
    });
    const request = http.expectOne(`${URL}/files/f1`);
    expect(request.request.method).toBe('DELETE');
    request.flush({ ticket: { ...TICKET, files: [FILES[1]] } });
    await removal;
    await settle();
    expect(rows()).toHaveLength(1);
    expect(said()).toEqual(['Fichier retiré.']);
  });
});
