import { BreakpointObserver, Breakpoints } from '@angular/cdk/layout';
import {
  Component,
  ElementRef,
  computed,
  inject,
  input,
  signal,
  viewChild,
  type OnInit,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { MatTooltip } from '@angular/material/tooltip';
import {
  documentExtensionOf,
  documentMeta,
  type PublicDocumentDto,
} from '@pumas/shared-contracts';
import { map, tap, type Observable } from 'rxjs';
import {
  SiteDocumentsService,
  type SiteDocumentsKind,
} from '../../core/site-content/site-documents.service';
import { openConfirmDialog } from '../dialog/confirm-dialog';
import { DESKTOP_DIALOG_CONFIG } from '../dialog/dialog-config';
import {
  DocumentNameDialog,
  type DocumentNameDialogData,
} from './document-name-dialog';
import {
  deleteDocumentConfirmation,
  replaceDocumentConfirmation,
} from './site-documents-confirmations';
import {
  DOCUMENT_ACCEPT,
  documentFailureMessage,
  documentFileError,
  fileLabel,
  isDocumentNotFound,
} from './site-documents-messages';

/** Texts that differ between the pages using {@link SiteDocuments}. */
export interface SiteDocumentsCopy {
  /** Kicker of the add and rename dialogs: the name of the page. */
  readonly dialogKicker: string;
  /** Help text of the « Nom affiché » field. */
  readonly labelHint: string;
  readonly emptyTitle: string;
  readonly emptyText: string;
  /** Button of the empty state, opening the file picker. */
  readonly emptyActionLabel?: string;
  /** Message of a `DOCUMENT_LIMIT_REACHED` refusal. */
  readonly limitMessage: string;
  /** Line under the list. */
  readonly counter?: (count: number) => string;
}

type ListState = 'loading' | 'error' | 'ready';

/** The file picker serves the add and the replacement of a document. */
type PickerPurpose =
  | { readonly action: 'add' }
  | { readonly action: 'replace'; readonly document: PublicDocumentDto };

/** Placeholder lines of the loading state. */
const SKELETON_WIDTHS = ['62%', '48%', '55%'] as const;

/**
 * Management of the documents under one R2 prefix (DT-056), shared by the
 * Inscription and Partenaires pages: the list (each name is the download
 * link), then rename, replace and delete per row. The page adds through
 * {@link openAdd} and reads {@link canAdd} / {@link limitReached} for its
 * header. A chosen file is checked (type, size, empty) before any dialog;
 * every successful operation reloads the list from the API, and so does
 * closing a dialog refused because the document was deleted elsewhere.
 */
@Component({
  selector: 'app-site-documents',
  imports: [MatButtonModule, MatIconModule, MatTooltip],
  templateUrl: './site-documents.html',
  styleUrl: './site-documents.scss',
})
export class SiteDocuments implements OnInit {
  readonly kind = input.required<SiteDocumentsKind>();
  readonly max = input.required<number>();
  readonly copy = input.required<SiteDocumentsCopy>();

  private readonly service = inject(SiteDocumentsService);
  private readonly dialog = inject(MatDialog);
  private readonly breakpoints = inject(BreakpointObserver);
  private readonly picker =
    viewChild.required<ElementRef<HTMLInputElement>>('picker');

  protected readonly accept = DOCUMENT_ACCEPT;
  protected readonly skeletonWidths = SKELETON_WIDTHS;
  protected readonly documentMeta = documentMeta;
  protected readonly state = signal<ListState>('loading');
  protected readonly documents = signal<readonly PublicDocumentDto[]>([]);
  /** Refusal of a chosen file, shown under the list. */
  protected readonly notice = signal<string | null>(null);
  private purpose: PickerPurpose = { action: 'add' };

  /** Below 960 px (shell compact format): the dialogs open full screen. */
  private readonly isCompact = toSignal(
    this.breakpoints
      .observe([Breakpoints.XSmall, Breakpoints.Small])
      .pipe(map((r) => r.matches)),
    { initialValue: false },
  );

  /** Loaded and under the limit. */
  readonly canAdd = computed(
    () => this.state() === 'ready' && this.documents().length < this.max(),
  );
  /** Loaded and at the limit. */
  readonly limitReached = computed(
    () => this.state() === 'ready' && this.documents().length >= this.max(),
  );

  ngOnInit(): void {
    this.load();
  }

  /** Opens the file picker, then the name dialog. */
  openAdd(): void {
    this.openPicker({ action: 'add' });
  }

  /** A reload after an operation keeps the current rows until the answer. */
  protected load(): void {
    if (this.state() !== 'ready') this.state.set('loading');
    this.service.list(this.kind()).subscribe({
      next: (documents) => {
        this.documents.set(documents);
        this.state.set('ready');
      },
      error: () => this.state.set('error'),
    });
  }

  protected downloadHref(document: PublicDocumentDto): string {
    return this.service.downloadHref(this.kind(), document.fileName);
  }

  protected replace(document: PublicDocumentDto): void {
    this.openPicker({ action: 'replace', document });
  }

  protected onFileChosen(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    const refusal = documentFileError(file);
    this.notice.set(refusal);
    if (refusal) return;
    const purpose = this.purpose;
    if (purpose.action === 'add') this.openAddDialog(file);
    else this.confirmReplace(purpose.document, file);
  }

  protected rename(document: PublicDocumentDto): void {
    let gone = false;
    this.openNameDialog(
      {
        mode: 'rename',
        kicker: this.copy().dialogKicker,
        hint: this.copy().labelHint,
        initialLabel: document.label,
        submit: (label) =>
          this.watchGone(
            this.service.rename(this.kind(), document.fileName, label),
            () => (gone = true),
          ),
        failureMessage: (err) => this.failureMessage(err),
      },
      () => gone,
    );
  }

  protected remove(document: PublicDocumentDto): void {
    openConfirmDialog(
      this.dialog,
      deleteDocumentConfirmation(document, () =>
        this.service.remove(this.kind(), document.fileName),
      ),
    ).subscribe((confirmed) => {
      if (confirmed) this.load();
    });
  }

  private openPicker(purpose: PickerPurpose): void {
    this.purpose = purpose;
    this.notice.set(null);
    this.picker().nativeElement.click();
  }

  private openAddDialog(file: File): void {
    this.openNameDialog({
      mode: 'add',
      kicker: this.copy().dialogKicker,
      hint: this.copy().labelHint,
      initialLabel: fileLabel(file.name),
      file,
      submit: (label, chosen = file) =>
        this.service.add(this.kind(), chosen, label),
      failureMessage: (err, sent) => this.failureMessage(err, sent),
    });
  }

  private confirmReplace(document: PublicDocumentDto, file: File): void {
    let gone = false;
    openConfirmDialog(
      this.dialog,
      replaceDocumentConfirmation(document, file, () =>
        this.watchGone(
          this.service.replace(this.kind(), document.fileName, file),
          () => (gone = true),
        ),
      ),
    ).subscribe((confirmed) => {
      if (confirmed || gone) this.load();
    });
  }

  /**
   * Calls `onGone` when the API answers that the document no longer exists:
   * the dialog shows the refusal, and the list is reloaded once it closes.
   */
  private watchGone<T>(
    operation: Observable<T>,
    onGone: () => void,
  ): Observable<T> {
    return operation.pipe(
      tap({
        error: (err: unknown) => {
          if (isDocumentNotFound(err)) onGone();
        },
      }),
    );
  }

  /**
   * 520 px pinned near the top on desktop, full screen in compact (as
   * Accounts). The list is reloaded after a success, or after a close that
   * followed a refusal for a document deleted elsewhere (`gone`).
   */
  private openNameDialog(
    data: DocumentNameDialogData,
    gone: () => boolean = () => false,
  ): void {
    const compact = this.isCompact();
    this.dialog
      .open<DocumentNameDialog, DocumentNameDialogData, boolean>(
        DocumentNameDialog,
        {
          data,
          width: compact ? '100vw' : '520px',
          maxWidth: '100vw',
          height: compact ? '100dvh' : undefined,
          ...(compact ? {} : DESKTOP_DIALOG_CONFIG),
          // The name field, not « Changer » which comes first in add mode.
          autoFocus: 'input[matInput]',
        },
      )
      .afterClosed()
      .subscribe((done) => {
        if (done || gone()) this.load();
      });
  }

  private failureMessage(err: unknown, file?: File): string {
    return documentFailureMessage(err, {
      extension: file
        ? (documentExtensionOf(file.name) ?? undefined)
        : undefined,
      limitMessage: this.copy().limitMessage,
    });
  }
}
