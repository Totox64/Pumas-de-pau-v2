import { Component, ViewEncapsulation, inject } from '@angular/core';
import { MatButton, MatIconButton } from '@angular/material/button';
import { MatIcon } from '@angular/material/icon';
import {
  MAT_SNACK_BAR_DATA,
  MatSnackBarAction,
  MatSnackBarActions,
  MatSnackBarLabel,
  MatSnackBarRef,
} from '@angular/material/snack-bar';
import type { SnackOptions } from './snack';

/**
 * `encapsulation: None` (DT-022): the Material snack-bar surface lies outside
 * this component's view. The styles ship with this chunk instead of the global
 * theme, under the unique `app-snack` prefix. Black surface, white text, gold
 * edge and actions (DT-031 tokens).
 */
const SNACK_STYLES = `
  .app-snack-panel {
    --mat-snack-bar-container-color: var(--black);
    --mat-snack-bar-supporting-text-color: var(--white);
    --mat-snack-bar-button-color: var(--pumas-gold);
    --mat-snack-bar-container-shape: var(--radius-card);
  }

  .app-snack-panel .mat-mdc-snackbar-surface {
    border-left: 3px solid var(--pumas-gold);
    box-shadow: var(--shadow-float);
  }

  @media (max-width: 599.98px) {
    .app-snack-panel {
      margin: 16px;
    }
  }

  /* Material tints the actions' state layer with their colour (gold): white
     instead. Same specificity as Material's rule, plus the panel class. */
  .app-snack-panel.mat-mdc-snack-bar-container
    .app-snack__action.mat-mdc-snack-bar-action:not(:disabled) {
    --mat-button-text-state-layer-color: var(--white);
    --mat-icon-button-state-layer-color: var(--white);
  }

  .app-snack {
    display: flex;
    align-items: center;
    justify-content: space-between;
  }

  .app-snack__icon {
    flex: none;
    margin-right: 8px;
    color: var(--pumas-gold);
  }

  .app-snack__actions {
    display: flex;
    align-items: center;
  }

  .app-snack__action {
    min-height: 44px;
  }

  .app-snack__close {
    min-width: 44px;
    --mat-icon-button-icon-color: var(--pumas-gold);
  }

  .app-snack__action:focus-visible,
  .app-snack__close:focus-visible {
    outline: var(--focus-ring);
    outline-offset: 2px;
  }
`;

/** Content of the club snack-bar, opened by the `Snack` service. */
@Component({
  selector: 'app-snack',
  imports: [
    MatButton,
    MatIconButton,
    MatIcon,
    MatSnackBarLabel,
    MatSnackBarActions,
    MatSnackBarAction,
  ],
  host: { class: 'app-snack' },
  template: `
    @if (icon) {
      <mat-icon class="app-snack__icon" aria-hidden="true">{{ icon }}</mat-icon>
    }
    <span matSnackBarLabel>{{ data.message }}</span>
    @if (data.action || data.closable) {
      <span class="app-snack__actions" matSnackBarActions>
        @if (data.action) {
          <button
            class="app-snack__action"
            mat-button
            matSnackBarAction
            type="button"
            (click)="ref.dismissWithAction()"
          >
            {{ data.action }}
          </button>
        }
        @if (data.closable) {
          <button
            class="app-snack__action app-snack__close"
            mat-icon-button
            matSnackBarAction
            type="button"
            aria-label="Fermer"
            (click)="ref.dismiss()"
          >
            <mat-icon>close</mat-icon>
          </button>
        }
      </span>
    }
  `,
  styles: SNACK_STYLES,
  encapsulation: ViewEncapsulation.None,
})
export class SnackComponent {
  protected readonly data = inject<SnackOptions>(MAT_SNACK_BAR_DATA);
  protected readonly ref = inject(MatSnackBarRef);
  protected readonly icon =
    this.data.kind === 'success'
      ? 'check'
      : this.data.kind === 'question'
        ? this.data.icon
        : null;
}
