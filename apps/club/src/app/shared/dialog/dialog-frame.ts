import {
  Component,
  Directive,
  ViewEncapsulation,
  computed,
  contentChild,
  input,
  output,
} from '@angular/core';
import { MatButton, MatIconButton } from '@angular/material/button';
import {
  MatDialogActions,
  MatDialogContent,
  MatDialogTitle,
} from '@angular/material/dialog';
import { MatIcon } from '@angular/material/icon';
import { MatTooltip } from '@angular/material/tooltip';
import type { DialogAction } from './dialog-action';

/**
 * Marks the bar note of a {@link DialogFrame} (« * champs obligatoires »,
 * lock summary): the frame renders its bar for a note alone, so it needs to
 * know the note is there, which a bare `ng-content` selector cannot tell.
 */
@Directive({ selector: '[appDialogNote]' })
export class DialogNote {}

/**
 * `encapsulation: None` (DT-022, DT-060): the frame styles content projected
 * from each dialog (rich kicker, note) and outweighs Material's dialog rules,
 * so its styles ship with this chunk under the unique `app-dialog` prefix.
 * Rules overriding Material carry its class as well, to outweigh its
 * single-class selectors whatever the style injection order.
 */
const DIALOG_FRAME_STYLES = `
  .app-dialog {
    display: flex;
    flex-direction: column;
    flex: 1 1 auto;
    min-height: 0;
  }

  .app-dialog__head {
    flex: none;
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: var(--space-4);
    padding: var(--space-6) var(--space-6) var(--space-4);
    border-bottom: 1px solid var(--grey-200);
  }

  .app-dialog__heading {
    min-width: 0;
  }

  .app-dialog__bar {
    width: 48px;
    height: 4px;
    margin: 0 0 var(--space-3);
    border-radius: 999px;
    background: var(--loss);
  }

  .app-dialog__kicker,
  .app-dialog [appDialogKicker] {
    margin: 0 0 var(--space-1);
    font-family: var(--font-label);
    font-size: 12px;
    font-weight: 700;
    letter-spacing: 0.14em;
    text-transform: uppercase;
    color: var(--pumas-gold-text);
  }

  .app-dialog--danger .app-dialog__kicker,
  .app-dialog--danger [appDialogKicker] {
    color: var(--loss);
  }

  /* Material's title padding and baseline strut are reset: the title lines
     up with the kicker and the meta. */
  .app-dialog__title.mat-mdc-dialog-title {
    margin: 0;
    padding: 0;
    white-space: normal;
    line-height: 1.3;
    color: var(--mat-sys-on-surface);
  }

  .app-dialog__title.mat-mdc-dialog-title::before {
    display: none;
  }

  .app-dialog__meta {
    margin: var(--space-1) 0 0;
    color: var(--grey-700);
    font: var(--mat-sys-body-small);
  }

  /* 24 px between the end of the content and the bar, scroll bottom included. */
  .app-dialog__content.mat-mdc-dialog-content {
    padding-bottom: var(--space-6);
  }

  .app-dialog__actions.mat-mdc-dialog-actions {
    flex: none;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-2) var(--space-3);
    padding: var(--space-4) var(--space-6) 20px;
    background: var(--grey-50);
    border-top: 1px solid var(--grey-200);
  }

  .app-dialog__actions.mat-mdc-dialog-actions .mat-mdc-button-base {
    margin: 0;
  }

  .app-dialog__note {
    font: var(--mat-sys-body-small);
    color: var(--grey-700);
  }

  .app-dialog__spacer {
    flex: 1 1 auto;
  }

  .app-dialog__action {
    min-height: 44px;
  }

  /* Compact, full screen (100dvh): the frame fills Material's flex-column
     surface and only the content scrolls, which pushes the bar to the bottom
     of the screen. Material caps the content at 65vh: lifted here, kept on
     desktop. A non-full-screen surface keeps its natural height. */
  @media (max-width: 959.98px) {
    .mat-mdc-dialog-component-host > .app-dialog > .app-dialog__content.mat-mdc-dialog-content {
      flex: 1 1 auto;
      max-height: none;
    }
  }

  /* Mobile: the note sits above the buttons, which share the width. */
  @media (max-width: 520px) {
    .app-dialog__actions.mat-mdc-dialog-actions {
      padding: 12px var(--space-4) var(--space-4);
    }

    .app-dialog__note {
      flex: 1 1 100%;
      order: -1;
    }

    .app-dialog__spacer {
      display: none;
    }

    .app-dialog__action {
      flex: 1 1 0;
    }
  }
`;

/**
 * Shared frame of every club dialog: header (kicker, title, meta, close
 * cross), scrolling content and actions bar (note, exit and primary buttons).
 * Used as the root of each dialog's template; the dialog keeps its own logic
 * and wires the cross through `closeRequested`.
 */
@Component({
  selector: 'app-dialog-frame',
  imports: [
    MatButton,
    MatIconButton,
    MatDialogActions,
    MatDialogContent,
    MatDialogTitle,
    MatIcon,
    MatTooltip,
  ],
  host: {
    class: 'app-dialog',
    '[class.app-dialog--danger]': "tone() === 'danger'",
  },
  template: `
    <header class="app-dialog__head">
      <div class="app-dialog__heading">
        @if (tone() === 'danger') {
          <div class="app-dialog__bar"></div>
        }
        <ng-content select="[appDialogKicker]">
          @if (kicker()) {
            <p class="app-dialog__kicker">{{ kicker() }}</p>
          }
        </ng-content>
        <h2 mat-dialog-title class="app-dialog__title">{{ title() }}</h2>
        <ng-content select="[appDialogMeta]">
          @if (meta()) {
            <p class="app-dialog__meta">{{ meta() }}</p>
          }
        </ng-content>
      </div>
      <button
        mat-icon-button
        type="button"
        aria-label="Fermer"
        data-testid="dialog-close"
        [disabled]="closeDisabled()"
        (click)="closeRequested.emit()"
      >
        <mat-icon>close</mat-icon>
      </button>
    </header>

    <mat-dialog-content class="app-dialog__content">
      <ng-content />
    </mat-dialog-content>

    @if (hasBar()) {
      <mat-dialog-actions class="app-dialog__actions">
        <!-- "Autres actions" menu trigger (data-testid="dialog-menu") goes here. -->
        @if (note()) {
          <div class="app-dialog__note">
            <ng-content select="[appDialogNote]" />
          </div>
        }
        <span class="app-dialog__spacer"></span>
        @if (exitAction(); as a) {
          <button
            mat-stroked-button
            type="button"
            class="app-dialog__action"
            #tooltip="matTooltip"
            [attr.data-testid]="a.testId ?? null"
            [attr.aria-busy]="a.busy || null"
            [attr.cdkFocusInitial]="a.initialFocus ? '' : null"
            [disabled]="!!a.disabled || !!a.disabledReason"
            [disabledInteractive]="!!a.disabledReason"
            [matTooltip]="a.disabledReason ?? ''"
            matTooltipTouchGestures="off"
            (click)="activate(a, tooltip)"
          >
            @if (a.icon) {
              <mat-icon>{{ a.icon }}</mat-icon>
            }
            {{ a.label }}
            @if (a.disabledReason) {
              <mat-icon iconPositionEnd>info</mat-icon>
            }
          </button>
        }
        @if (primaryAction(); as a) {
          <button
            mat-flat-button
            type="button"
            class="app-dialog__action"
            #tooltip="matTooltip"
            [attr.data-testid]="a.testId ?? null"
            [attr.aria-busy]="a.busy || null"
            [attr.cdkFocusInitial]="a.initialFocus ? '' : null"
            [disabled]="!!a.disabled || !!a.disabledReason"
            [disabledInteractive]="!!a.disabledReason"
            [matTooltip]="a.disabledReason ?? ''"
            matTooltipTouchGestures="off"
            (click)="activate(a, tooltip)"
          >
            @if (a.icon) {
              <mat-icon>{{ a.icon }}</mat-icon>
            }
            {{ a.label }}
            @if (a.disabledReason) {
              <mat-icon iconPositionEnd>info</mat-icon>
            }
          </button>
        }
      </mat-dialog-actions>
    }
  `,
  styles: DIALOG_FRAME_STYLES,
  encapsulation: ViewEncapsulation.None,
})
export class DialogFrame {
  readonly title = input.required<string>();
  readonly kicker = input<string>();
  readonly meta = input<string>();
  readonly tone = input<'neutral' | 'danger'>('neutral');
  readonly closeDisabled = input(false);
  readonly exitAction = input<DialogAction>();
  readonly primaryAction = input<DialogAction>();
  readonly menuActions = input<readonly DialogAction[]>([]);

  readonly closeRequested = output<void>();

  protected readonly note = contentChild(DialogNote);
  protected readonly hasBar = computed(
    () =>
      !!this.exitAction() ||
      !!this.primaryAction() ||
      this.menuActions().length > 0 ||
      !!this.note(),
  );

  /**
   * A business reason opens the tooltip instead of running the action:
   * `disabledInteractive` keeps the button focusable and clickable so the
   * reason can be read, hence this guard.
   */
  protected activate(action: DialogAction, tooltip: MatTooltip): void {
    if (action.disabledReason) {
      tooltip.show();
      return;
    }
    if (action.disabled) return;
    action.run();
  }
}
