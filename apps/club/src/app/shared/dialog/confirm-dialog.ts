import { Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormControl } from '@angular/forms';
import {
  MAT_DIALOG_DATA,
  MatDialog,
  MatDialogRef,
} from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { map, type Observable } from 'rxjs';
import { PasswordField } from '../password-field/password-field';
import { ChoiceCards, type ChoiceCard } from './choice-cards';
import type {
  DialogAction,
  DialogCancelAction,
  DialogTone,
} from './dialog-action';
import { DialogFrame } from './dialog-frame';

/** Bulleted consequence; `kept` marks what the action leaves in place. */
export interface ConfirmDialogItem {
  readonly text: string;
  readonly kept?: boolean;
}

/** Summary card of the object at stake (e.g. the event being deleted). */
export interface ConfirmDialogDetail {
  /** Small capitals badge before the heading; `strong` = black on gold, `outline` = ink on white. */
  readonly badge?: {
    readonly label: string;
    readonly strong?: boolean;
    readonly outline?: boolean;
  };
  readonly heading: string;
  readonly lines: readonly string[];
}

export interface ConfirmDialogChoice extends ChoiceCard {
  readonly paragraphs: readonly string[];
  readonly confirmLabel: string;
  readonly action: () => Observable<unknown>;
  /** Replaces the dialog's `failureMessage` for this option. */
  readonly failureMessage?: (err: unknown) => string | null;
}

export interface ConfirmDialogData {
  readonly title: string;
  /** Capitals line above the title; red with a red rule in the `danger` tone. */
  readonly kicker?: string;
  /** Line under the title (e.g. the event at stake). */
  readonly meta?: string;
  readonly tone?: DialogTone;
  readonly paragraphs?: readonly string[];
  readonly items?: readonly ConfirmDialogItem[];
  readonly detail?: ConfirmDialogDetail;
  /** Alert box with a warning icon, under the detail card. */
  readonly warning?: string;
  readonly confirmLabel: string;
  /** Word to type before confirming (irreversible actions of high stakes). */
  readonly confirmWord?: string;
  /**
   * Label of a password field (`type="password"`, current password): confirm
   * stays disabled while it is empty and `action` receives its value.
   */
  readonly passwordLabel?: string;
  /**
   * Run on confirm (with the typed password when `passwordLabel` is set): the
   * dialog stays open, keeping the typed password, until it succeeds, then
   * closes with `true`.
   */
  readonly action?: (password: string) => Observable<unknown>;
  /**
   * Several ways to confirm: cards after the detail card; the text, the button
   * label and the action follow the chosen option and replace `paragraphs`,
   * `confirmLabel` and `action`.
   */
  readonly choice?: {
    /** Name of the group, for screen readers. */
    readonly label: string;
    readonly initial: string;
    readonly options: readonly ConfirmDialogChoice[];
  };
  /**
   * Message shown in the dialog when `action` fails; `null` when the intent
   * is met anyway (e.g. already deleted elsewhere): the dialog then closes
   * with `true`. Defaults to a generic message.
   */
  readonly failureMessage?: (err: unknown) => string | null;
}

/** Default refusal message of an action, also used outside the dialog. */
export const GENERIC_FAILURE = 'L’opération a échoué. Réessayez.';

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
    DialogFrame,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    PasswordField,
  ],
  template: `
    <app-dialog-frame
      [title]="data.title"
      [kicker]="data.kicker"
      [meta]="data.meta"
      [tone]="data.tone ?? 'neutral'"
      [closeDisabled]="running()"
      [cancelAction]="cancelAction()"
      [primaryAction]="primaryAction()"
      (closeRequested)="close(false)"
    >
      <div class="confirm__content">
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
                  [class.confirm__badge--outline]="badge.outline"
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
        @if (data.warning; as warning) {
          <div class="confirm__warning" role="alert">
            <mat-icon class="confirm__warning-icon">warning</mat-icon>
            <span>{{ warning }}</span>
          </div>
        }
        @if (data.choice; as choice) {
          <app-choice-cards
            [initialFocus]="initialFocus === 'choice'"
            [label]="choice.label"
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
              [attr.cdkFocusInitial]="initialFocus === 'word' ? '' : null"
              autocomplete="off"
              [value]="typed()"
              (input)="typed.set($any($event.target).value)"
            />
          </mat-form-field>
        }
        @if (data.passwordLabel; as label) {
          <app-password-field
            [control]="passwordControl"
            [label]="label"
            autocomplete="current-password"
            testId="confirm-password"
            [initialFocus]="true"
          />
        }
        @if (error(); as message) {
          <p class="confirm__error" role="alert">{{ message }}</p>
        }
      </div>
    </app-dialog-frame>
  `,
  styles: `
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
    .confirm__badge--outline {
      border-color: var(--ink);
      background: var(--white);
      color: var(--ink);
    }
    .confirm__meta {
      font: var(--mat-sys-body-medium);
      color: var(--grey-700);
    }
    .confirm__warning {
      display: flex;
      align-items: flex-start;
      gap: var(--space-2);
      padding: var(--space-3) var(--space-4);
      border: 1px solid var(--pumas-gold-light);
      border-radius: var(--radius-input);
      background: var(--pumas-gold-pale);
    }
    .confirm__warning-icon {
      flex: none;
      color: var(--pumas-gold-text);
    }
    .confirm__field {
      width: 100%;
    }
    .confirm__error {
      margin: 0;
      color: var(--mat-sys-error);
    }
  `,
})
export class ConfirmDialog {
  protected readonly data = inject<ConfirmDialogData>(MAT_DIALOG_DATA);
  private readonly ref =
    inject<MatDialogRef<ConfirmDialog, boolean>>(MatDialogRef);

  protected readonly typed = signal('');
  protected readonly running = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly passwordControl = new FormControl('', {
    nonNullable: true,
  });
  protected readonly password = toSignal(this.passwordControl.valueChanges, {
    initialValue: '',
  });
  /** Initial focus: the password or confirm word, else the scope choice, else Cancel. */
  protected readonly initialFocus: 'word' | 'choice' | 'cancel' = this.data
    .confirmWord
    ? 'word'
    : this.data.choice
      ? 'choice'
      : 'cancel';
  protected readonly chosen = signal(this.data.choice?.initial ?? '');
  protected readonly option = computed(() =>
    this.data.choice?.options.find((o) => o.key === this.chosen()),
  );
  protected readonly canConfirm = computed(
    () =>
      (!this.data.confirmWord || this.typed() === this.data.confirmWord) &&
      (!this.data.passwordLabel || this.password() !== ''),
  );

  protected readonly cancelAction = computed<DialogCancelAction>(() => ({
    testId: 'cancel',
    disabled: this.running(),
    initialFocus: this.initialFocus === 'cancel' && !this.data.passwordLabel,
    run: () => this.close(false),
  }));
  protected readonly primaryAction = computed<DialogAction>(() => ({
    label: this.option()?.confirmLabel ?? this.data.confirmLabel,
    testId: 'confirm',
    disabled: !this.canConfirm() || this.running(),
    busy: this.running(),
    run: () => this.confirm(),
  }));

  protected confirm(): void {
    if (!this.canConfirm() || this.running()) return;
    const action = this.option()?.action ?? this.data.action;
    if (!action) {
      this.close(true);
      return;
    }
    this.setRunning(true);
    this.error.set(null);
    action(this.password()).subscribe({
      complete: () => this.close(true),
      error: (err: unknown) => {
        const failureMessage =
          this.option()?.failureMessage ?? this.data.failureMessage;
        const message = failureMessage ? failureMessage(err) : GENERIC_FAILURE;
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
    if (running) this.passwordControl.disable();
    else this.passwordControl.enable();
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
