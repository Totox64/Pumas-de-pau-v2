import { BreakpointObserver, Breakpoints } from '@angular/cdk/layout';
import {
  Component,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  inject,
  signal,
  type OnInit,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { MatTooltip } from '@angular/material/tooltip';
import {
  PARTNERSHIP_DOCUMENTS_MAX,
  PARTNERS_MAX,
  type PartnerDto,
  type PartnerMoveDirection,
} from '@pumas/shared-contracts';
import { map } from 'rxjs';
import { PartnersService } from '../../core/site-content/partners.service';
import { openConfirmDialog } from '../../shared/dialog/confirm-dialog';
import { DESKTOP_DIALOG_CONFIG } from '../../shared/dialog/dialog-config';
import { Page } from '../../shared/page/page';
import {
  SiteDocuments,
  type SiteDocumentsCopy,
} from '../../shared/site-documents/site-documents';
import { BUREAU_ADMIN_BREADCRUMB } from '../bureau-admin-hub/bureau-admin-breadcrumb';
import { partnerDeleteConfirmation } from './partner-delete-confirmation';
import { PartnerDialog, type PartnerDialogData } from './partner-dialog';
import { PARTNER_GROUP_TITLES } from './partner-groups';
import { PARTNERS_LIMIT_MESSAGE } from './partner-messages';

type ListState = 'loading' | 'error' | 'ready';

/** Placeholder lines of the loading state. */
const SKELETON_WIDTHS = ['62%', '48%', '55%'] as const;

/** Copy of the partnership file section (single file, DT-056). */
const PARTNERSHIP_COPY: SiteDocumentsCopy = {
  dialogKicker: 'Dossier de partenariat',
  labelHint: "Le visiteur lit ce nom dans l'encart Devenir partenaire.",
  emptyTitle: 'Aucun dossier',
  emptyText:
    "L'encart « Devenir partenaire » du site donne seulement l'e-mail du club.",
  emptyActionLabel: 'Envoyer le dossier',
  limitMessage: 'Un dossier est déjà en place : remplacez-le.',
};

/** "pau.fr" for "https://www.pau.fr/accueil"; the raw link if unparsable. */
function linkHost(url: string): string {
  try {
    return new URL(url).host.replace(/^www\./, '');
  } catch {
    return url;
  }
}

/**
 * « Partenaires » page of the bureau (DF-019, DT-058): the partners of the
 * site by group, in the site's order, moved up and down one step at a time
 * (saved at once), added and edited in {@link PartnerDialog}, deleted after
 * confirmation; then the partnership file through the shared document list.
 * Every change but a move reloads the list from the API, and so does closing
 * a dialog after a refusal showing the list is stale; a move shows the list
 * the API answers, keeps the focus on the moved row and announces its new
 * position.
 */
@Component({
  selector: 'app-site-partners',
  imports: [MatButtonModule, MatIconModule, MatTooltip, Page, SiteDocuments],
  templateUrl: './site-partners.html',
  styleUrl: './site-partners.scss',
})
export class SitePartners implements OnInit {
  private readonly service = inject(PartnersService);
  private readonly dialog = inject(MatDialog);
  private readonly breakpoints = inject(BreakpointObserver);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);

  protected readonly breadcrumb = BUREAU_ADMIN_BREADCRUMB;
  protected readonly limitMessage = PARTNERS_LIMIT_MESSAGE;
  protected readonly partnershipCopy = PARTNERSHIP_COPY;
  protected readonly partnershipMax = PARTNERSHIP_DOCUMENTS_MAX;
  protected readonly skeletonWidths = SKELETON_WIDTHS;
  protected readonly state = signal<ListState>('loading');
  private readonly partners = signal<readonly PartnerDto[]>([]);
  /**
   * A move is running: the order buttons wait for its answer, marked
   * `aria-disabled` only, so the focused one keeps the focus.
   */
  protected readonly moving = signal(false);
  protected readonly moveError = signal<string | null>(null);
  /** Polite announcement of the last move's result. */
  protected readonly moveStatus = signal('');

  /** Below 960 px (shell compact format): the dialog opens full screen. */
  private readonly isCompact = toSignal(
    this.breakpoints
      .observe([Breakpoints.XSmall, Breakpoints.Small])
      .pipe(map((r) => r.matches)),
    { initialValue: false },
  );

  /** Both groups, always, each with its partners in the order received. */
  protected readonly groups = computed(() =>
    PARTNER_GROUP_TITLES.map(({ key, title }) => {
      const partners = this.partners().filter((p) => p.group === key);
      const count = partners.length;
      return {
        key,
        title,
        count: `${count} ${count > 1 ? 'partenaires' : 'partenaire'}`,
        rows: partners.map((partner) => ({
          partner,
          host: linkHost(partner.url),
          logoSrc: this.service.logoSrc(partner.logoFileName),
        })),
      };
    }),
  );
  protected readonly canAdd = computed(
    () => this.state() === 'ready' && this.partners().length < PARTNERS_MAX,
  );
  protected readonly limitReached = computed(
    () => this.state() === 'ready' && this.partners().length >= PARTNERS_MAX,
  );

  ngOnInit(): void {
    this.load();
  }

  /**
   * A reload after an operation keeps the current rows until the answer. A
   * successful one clears the failure of an earlier move, except the reload
   * that follows that failure.
   */
  protected load(keepMoveError = false): void {
    if (this.state() !== 'ready') this.state.set('loading');
    this.service.list().subscribe({
      next: (partners) => {
        this.partners.set(partners);
        this.state.set('ready');
        if (!keepMoveError) this.moveError.set(null);
      },
      error: () => this.state.set('error'),
    });
  }

  protected move(partner: PartnerDto, direction: PartnerMoveDirection): void {
    if (this.moving()) return;
    this.moving.set(true);
    this.moveError.set(null);
    this.moveStatus.set('');
    this.service.move(partner.id, direction).subscribe({
      next: (partners) => {
        this.partners.set(partners);
        this.moving.set(false);
        this.announceMove(partner, partners);
        afterNextRender(() => this.focusMoved(partner.id, direction), {
          injector: this.injector,
        });
      },
      error: () => {
        this.moving.set(false);
        this.moveError.set('Le déplacement a échoué. Réessayez.');
        this.load(true);
      },
    });
  }

  protected openAdd(): void {
    this.moveError.set(null);
    let stale = false;
    this.openDialog({ onStale: () => (stale = true) }, () => stale);
  }

  protected edit(partner: PartnerDto): void {
    this.moveError.set(null);
    let stale = false;
    this.openDialog({ partner, onStale: () => (stale = true) }, () => stale);
  }

  protected remove(partner: PartnerDto): void {
    this.moveError.set(null);
    openConfirmDialog(
      this.dialog,
      partnerDeleteConfirmation(partner, () => this.service.remove(partner.id)),
    ).subscribe((confirmed) => {
      if (confirmed) this.load();
    });
  }

  /** « Totem déplacé en position 2 sur 3. », the position within its group. */
  private announceMove(
    moved: PartnerDto,
    partners: readonly PartnerDto[],
  ): void {
    const group = partners.filter((p) => p.group === moved.group);
    const index = group.findIndex((p) => p.id === moved.id);
    if (index < 0) return;
    this.moveStatus.set(
      `${moved.name} déplacé en position ${index + 1} sur ${group.length}.`,
    );
  }

  /**
   * The focus stays on the moved row: on the button of the same direction,
   * or on the opposite one once the row reached a bound.
   */
  private focusMoved(id: string, direction: PartnerMoveDirection): void {
    const buttons = Array.from(
      this.host.nativeElement.querySelectorAll<HTMLButtonElement>(
        'button[data-move]',
      ),
    ).filter((b) => b.dataset['move'] === id);
    const same = buttons.find((b) => b.dataset['direction'] === direction);
    const target =
      same && !same.disabled ? same : buttons.find((b) => b !== same);
    target?.focus();
  }

  /**
   * 560 px pinned near the top on desktop, full screen in compact (as
   * Accounts). The list is reloaded after a save, or after a close that
   * followed a refusal showing the list is stale.
   */
  private openDialog(data: PartnerDialogData, stale: () => boolean): void {
    const compact = this.isCompact();
    this.dialog
      .open<PartnerDialog, PartnerDialogData, boolean>(PartnerDialog, {
        data,
        width: compact ? '100vw' : '560px',
        maxWidth: '100vw',
        height: compact ? '100dvh' : undefined,
        ...(compact ? {} : DESKTOP_DIALOG_CONFIG),
        autoFocus: 'input[matInput]',
      })
      .afterClosed()
      .subscribe((saved) => {
        if (saved || stale()) this.load();
      });
  }
}
