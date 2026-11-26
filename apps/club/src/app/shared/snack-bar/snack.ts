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
import type { SnackOptions } from './snack.service';

/** Panel class of the club snack-bar, styled by `Snack`. */
export const SNACK_PANEL_CLASS = 'app-snack-panel';

/**
 * Heights of the shell's top bar. Mirrors `$bar-height` / `$bar-height-compact`
 * in `app.scss`, guarded by `snack.spec.ts`.
 */
export const TOP_BAR_HEIGHT_PX = { extended: 62, compact: 56 } as const;

/**
 * Literal copies of the CDK's `Breakpoints.XSmall` / `Small`, the compact
 * threshold the shell (`app.ts`) and the pages observe. `snack.spec.ts` checks
 * them against the CDK, not against `app.ts`. Literals: the AOT compiler must
 * resolve component styles statically.
 */
export const COMPACT_MEDIA =
  '(max-width: 599.98px), (min-width: 600px) and (max-width: 959.98px)';
export const XSMALL_MEDIA = '(max-width: 599.98px)';

/**
 * `encapsulation: None` (DT-022): the Material snack-bar surface lies outside
 * this component's view. The styles ship with this chunk instead of the global
 * theme, under the unique `app-snack` prefix. Black surface, white text, gold
 * edge and actions (DT-031 tokens). Exported for its spec only.
 */
export const SNACK_STYLES = `
  .${SNACK_PANEL_CLASS} {
    --mat-snack-bar-container-color: var(--black);
    --mat-snack-bar-supporting-text-color: var(--white);
    --mat-snack-bar-button-color: var(--pumas-gold);
    --mat-snack-bar-container-shape: var(--radius-card);
  }

  .${SNACK_PANEL_CLASS} .mat-mdc-snackbar-surface {
    border-left: 3px solid var(--pumas-gold);
    box-shadow: var(--shadow-float);
  }

  /* The snack-bar lives in the CDK overlay (top: 0): the top margin clears the
     sticky top bar. */
  .${SNACK_PANEL_CLASS}.mat-mdc-snack-bar-container {
    margin-top: calc(${TOP_BAR_HEIGHT_PX.extended}px + var(--space-4));
  }

  /* Same breakpoints as the shell's compact layout (app.ts). Must stay after
     the base rule: same specificity, the later rule wins. */
  @media ${COMPACT_MEDIA} {
    .${SNACK_PANEL_CLASS}.mat-mdc-snack-bar-container {
      margin-top: calc(${TOP_BAR_HEIGHT_PX.compact}px + var(--space-4));
    }
  }

  @media ${XSMALL_MEDIA} {
    .${SNACK_PANEL_CLASS}.mat-mdc-snack-bar-container {
      margin-inline: var(--space-4);
    }
  }

  /* Material tints the actions' state layer with their colour (gold): white
     instead. Same specificity as Material's rule, plus the panel class. */
  .${SNACK_PANEL_CLASS}.mat-mdc-snack-bar-container
    .app-snack__action.mat-mdc-snack-bar-action:not(:disabled) {
    --mat-button-text-state-layer-color: var(--white);
    --mat-icon-button-state-layer-color: var(--white);
    /* Material already fades the text action's ripple to 0.1 opacity. */
    --mat-button-text-ripple-color: var(--white);
    --mat-icon-button-ripple-color: color-mix(
      in srgb,
      var(--white) 12%,
      transparent
    );
  }

  .app-snack {
    display: flex;
    align-items: center;
    justify-content: space-between;
  }

  .app-snack__icon {
    flex: none;
    width: 20px;
    height: 20px;
    font-size: 20px;
    margin-left: var(--space-4);
    margin-right: var(--space-2);
    color: var(--pumas-gold);
  }

  /* The surface has no left padding: the label carries the 16px, unless an icon
     (which carries it instead) precedes it. */
  .app-snack__icon + .mat-mdc-snack-bar-label.mdc-snackbar__label {
    padding-left: 0;
  }

  .app-snack__actions {
    display: flex;
    align-items: center;
  }

  .app-snack__action {
    min-height: 44px;
  }

  .app-snack__close {
    --mat-icon-button-icon-color: var(--pumas-gold);
    --mat-icon-button-state-layer-size: 44px;
    --mat-icon-button-container-shape: var(--radius-card);
  }

  .app-snack__action:focus-visible,
  .app-snack__close:focus-visible {
    outline: var(--focus-ring);
    outline-offset: 2px;
  }
`;

/** Content of the club snack-bar, opened by `SnackService`. */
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
export class Snack {
  protected readonly data = inject<SnackOptions>(MAT_SNACK_BAR_DATA);
  protected readonly ref = inject(MatSnackBarRef);
  protected readonly icon =
    this.data.kind === 'success'
      ? 'check'
      : this.data.kind === 'question'
        ? this.data.icon
        : null;
}
