import { Component, computed, inject, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import {
  MAT_DIALOG_DATA,
  MatDialog,
  MatDialogModule,
  MatDialogRef,
} from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { map, type Observable } from 'rxjs';
import { ChoiceCards, type ChoiceCard } from './choice-cards';

/** Bulleted consequence; `kept` marks what the action leaves in place. */
export interface ConfirmDialogItem {
  readonly text: string;
  readonly kept?: boolean;
}

/** Summary card of the object at stake (e.g. the event being deleted). */
export interface ConfirmDialogDetail {
  /** Small capitals badge before the heading; `strong` = black on gold. */
  readonly badge?: { readonly label: string; readonly strong?: boolean };
  readonly heading: string;
  readonly lines: readonly string[];
}

export interface ConfirmDialogChoice extends ChoiceCard {
  readonly paragraphs: readonly string[];
  readonly confirmLabel: string;
  readonly action: () => Observable<unknown>;
}

export interface ConfirmDialogData {
  readonly title: string;
  /** Capitals line above the title; red with a red rule in the `danger` tone. */
  readonly kicker?: string;
  readonly tone?: 'neutral' | 'danger';
  readonly paragraphs?: readonly string[];
  readonly items?: readonly ConfirmDialogItem[];
  readonly detail?: ConfirmDialogDetail;
  readonly confirmLabel: string;
  /** Word to type before confirming (irreversible actions of high stakes). */
  readonly confirmWord?: string;
  /** Run on confirm: the dialog stays open until it succeeds, then closes with `true`. */
  readonly action?: () => Observable<unknown>;
  /**
   * Several ways to confirm: cards after the detail card; the text, the button
   * label and the action follow the chosen option and replace `paragraphs`,
   * `confirmLabel` and `action`.
   */
  readonly choice?: {
    readonly initial: string;
    readonly options: readonly ConfirmDialogChoice[];
  };
  /** Confirm button in the danger colour. */
  readonly destructive?: boolean;
  /**
   * Message shown in the dialog when `action` fails; `null` when the intent
   * is met anyway (e.g. already deleted elsewhere): the dialog then closes
   * with `true`. Defaults to a generic message.
   */
  readonly failureMessage?: (err: unknown) => string | null;
}

const GENERIC_FAILURE = 'L’opération a échoué. Réessayez.';

/**
 * The app's single confirmation dialog (DT-047): every action that needs a
 * confirmation opens it through {@link openConfirmDialog} with its own texts,
 * instead of a page-specific dialog. Closes with `true` once confirmed (and
 * the optional action succeeded), `false` on cancel.
 */
@Component({
  selector: 'app-confirm-dialog',
  imports: [
    ChoiceCards,
    MatButtonModule,
    MatDialogModule,
    MatFormFieldModule,
    MatInputModule,
  ],
  template: `
    <div class="confirm__head">
      @if (data.kicker) {
        @if (danger) {
          <div class="confirm__bar"></div>
        }
        <p class="confirm__kicker" [class.confirm__kicker--danger]="danger">
          {{ data.kicker }}
        </p>
      }
      <h2 mat-dialog-title class="confirm__title">{{ data.title }}</h2>
    </div>
    <mat-dialog-content class="confirm__content">
      @if (!data.choice) {
        @for (paragraph of data.paragraphs ?? []; track $index) {
          <p class="confirm__text">{{ paragraph }}</p>
        }
      }
      @if (data.items?.length) {
        <ul class="confirm__items">
          @for (item of data.items; track $index) {
            <li class="confirm__item" [class.confirm__item--kept]="item.kept">
              {{ item.text }}
            </li>
          }
        </ul>
      }
      @if (data.detail; as detail) {
        <div class="confirm__card">
          <div class="confirm__row">
            @if (detail.badge; as badge) {
              <span
                class="confirm__badge"
                [class.confirm__badge--strong]="badge.strong"
                >{{ badge.label }}</span
              >
            }
            <strong>{{ detail.heading }}</strong>
          </div>
          @for (line of detail.lines; track $index) {
            <div class="confirm__meta">{{ line }}</div>
          }
        </div>
      }
      @if (data.choice; as choice) {
        <app-choice-cards
          [options]="choice.options"
          [stacked]="true"
          [disabled]="running()"
          [(value)]="chosen"
        />
        @for (paragraph of option()?.paragraphs; track $index) {
          <p class="confirm__text">{{ paragraph }}</p>
        }
      }
      @if (data.confirmWord; as word) {
        <mat-form-field appearance="outline" class="confirm__field">
          <mat-label>Saisissez {{ word }} pour confirmer</mat-label>
          <input
            matInput
            autocomplete="off"
            [value]="typed()"
            (input)="typed.set($any($event.target).value)"
          />
        </mat-form-field>
      }
      @if (error(); as message) {
        <p class="confirm__error" role="alert">{{ message }}</p>
      }
    </mat-dialog-content>
    <mat-dialog-actions align="end">
      <button
        mat-stroked-button
        type="button"
        data-testid="cancel"
        [disabled]="running()"
        (click)="close(false)"
      >
        Annuler
      </button>
      <button
        mat-flat-button
        type="button"
        data-testid="confirm"
        [class.confirm__destructive]="data.destructive"
        [disabled]="!canConfirm() || running()"
        [attr.aria-busy]="running() || null"
        (click)="confirm()"
      >
        {{ option()?.confirmLabel ?? data.confirmLabel }}
      </button>
    </mat-dialog-actions>
  `,
  styles: `
    .confirm__head {
      padding: var(--space-6) var(--space-6) 0;
    }
    .confirm__bar {
      width: 48px;
      height: 4px;
      margin: 0 0 var(--space-3);
      border-radius: 999px;
      background: var(--loss);
    }
    .confirm__kicker {
      margin: 0 0 var(--space-1);
      font-family: var(--font-label);
      font-size: 12px;
      font-weight: 700;
      letter-spacing: 0.14em;
      text-transform: uppercase;
      color: var(--pumas-gold-text);
    }
    .confirm__kicker--danger {
      color: var(--loss);
    }
    .confirm__title {
      margin: 0;
      padding: 0;
      white-space: normal;
      line-height: 1.3;
      color: var(--mat-sys-on-surface);
    }
    .confirm__title::before {
      display: none;
    }
    .confirm__content {
      display: flex;
      flex-direction: column;
      gap: var(--space-4);
    }
    .confirm__text {
      margin: 0;
      color: var(--grey-700);
    }
    .confirm__items,
    .confirm__card {
      margin: 0;
      background: var(--grey-50);
      border: 1px solid var(--grey-200);
      border-radius: var(--radius-card);
    }
    .confirm__items {
      padding: var(--space-4) var(--space-4) var(--space-4) var(--space-8);
    }
    .confirm__item--kept {
      color: var(--win);
    }
    .confirm__card {
      display: flex;
      flex-direction: column;
      gap: var(--space-1);
      padding: var(--space-4);
    }
    .confirm__row {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--space-2);
    }
    .confirm__badge {
      padding: 4px 10px;
      border-radius: 999px;
      border: 1px solid var(--pumas-gold-light);
      background: var(--pumas-gold-pale);
      font-family: var(--font-label);
      font-size: 11.5px;
      font-weight: 700;
      letter-spacing: 0.1em;
      text-transform: uppercase;
      color: var(--pumas-gold-text);
    }
    .confirm__badge--strong {
      border-color: var(--black);
      background: var(--black);
      color: var(--pumas-gold);
    }
    .confirm__meta {
      font: var(--mat-sys-body-medium);
      color: var(--grey-700);
    }
    .confirm__field {
      width: 100%;
    }
    .confirm__error {
      margin: 0;
      color: var(--mat-sys-error);
    }
    .confirm__destructive:not(:disabled) {
      --mat-button-filled-container-color: var(--loss);
      --mat-button-filled-label-text-color: var(--white);
    }
  `,
})
export class ConfirmDialog {
  protected readonly data = inject<ConfirmDialogData>(MAT_DIALOG_DATA);
  private readonly ref =
    inject<MatDialogRef<ConfirmDialog, boolean>>(MatDialogRef);

  protected readonly danger = this.data.tone === 'danger';
  protected readonly typed = signal('');
  protected readonly running = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly chosen = signal(this.data.choice?.initial ?? '');
  protected readonly option = computed(() =>
    this.data.choice?.options.find((o) => o.key === this.chosen()),
  );
  protected readonly canConfirm = computed(
    () => !this.data.confirmWord || this.typed() === this.data.confirmWord,
  );

  protected confirm(): void {
    if (!this.canConfirm() || this.running()) return;
    const action = this.option()?.action ?? this.data.action;
    if (!action) {
      this.close(true);
      return;
    }
    this.setRunning(true);
    this.error.set(null);
    action().subscribe({
      complete: () => this.close(true),
      error: (err: unknown) => {
        const message = this.data.failureMessage
          ? this.data.failureMessage(err)
          : GENERIC_FAILURE;
        if (message === null) {
          this.close(true);
          return;
        }
        this.setRunning(false);
        this.error.set(message);
      },
    });
  }

  protected close(confirmed: boolean): void {
    this.ref.close(confirmed);
  }

  /**
   * While the action runs, Escape and the backdrop cannot close the dialog:
   * the parent would otherwise miss a deletion the server already applied.
   */
  private setRunning(running: boolean): void {
    this.running.set(running);
    this.ref.disableClose = running;
  }
}

/** Opens {@link ConfirmDialog}; emits `true` once confirmed, `false` otherwise (cancel, Escape, backdrop). */
export function openConfirmDialog(
  dialog: MatDialog,
  data: ConfirmDialogData,
): Observable<boolean> {
  return dialog
    .open<ConfirmDialog, ConfirmDialogData, boolean>(ConfirmDialog, {
      data,
      maxWidth: '520px',
      autoFocus: 'first-tabbable',
    })
    .afterClosed()
    .pipe(map((confirmed) => confirmed === true));
}
