import {
  ChangeDetectionStrategy,
  Component,
  input,
  signal,
} from '@angular/core';
import { type FormControl, ReactiveFormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';

/**
 * The club app's single password field (DT-069): a Material outline field
 * with an eye button that shows or masks the input, each field on its own,
 * masked again whenever the component is created. It binds the page's own
 * control, so Material's error state (touched or parent form submitted) and
 * its required marker (from `Validators.required`) stay those of a plain
 * field. Errors carried by the form (e.g. a confirmation mismatch) stay on the
 * page.
 *
 * `Eager`: the field is checked with its page, like markup written in the
 * page. With `OnPush` its `MatInput` would miss the parent form's submission
 * and the errors set on the control by the page.
 */
@Component({
  selector: 'app-password-field',
  changeDetection: ChangeDetectionStrategy.Eager,
  imports: [
    ReactiveFormsModule,
    MatButtonModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
  ],
  template: `
    <mat-form-field appearance="outline">
      <mat-label>{{ label() }}</mat-label>
      <input
        matInput
        [formControl]="control()"
        [type]="shown() ? 'text' : 'password'"
        [attr.autocomplete]="autocomplete()"
        [attr.data-testid]="testId() ?? null"
        [attr.cdkFocusInitial]="initialFocus() ? '' : null"
      />
      <button
        mat-icon-button
        matSuffix
        type="button"
        data-testid="toggle-password"
        [disabled]="control().disabled"
        [attr.aria-label]="
          shown() ? 'Masquer le mot de passe' : 'Afficher le mot de passe'
        "
        [attr.aria-pressed]="shown()"
        (click)="shown.set(!shown())"
      >
        <mat-icon>{{ shown() ? 'visibility_off' : 'visibility' }}</mat-icon>
      </button>
      @if (hint(); as text) {
        <mat-hint>{{ text }}</mat-hint>
      }
      @if (errorMessage(); as message) {
        <mat-error>{{ message }}</mat-error>
      }
    </mat-form-field>
  `,
  styles: `
    :host {
      display: block;
    }

    mat-form-field {
      width: 100%;
    }
  `,
})
export class PasswordField {
  readonly control = input.required<FormControl<string>>();
  readonly label = input.required<string>();
  readonly autocomplete = input.required<'current-password' | 'new-password'>();
  readonly hint = input<string>();
  /**
   * Message per error key, keys in priority order: only the first error the
   * control carries is shown.
   */
  readonly errorMessages = input<Readonly<Record<string, string>>>({});
  /** `data-testid` of the input. */
  readonly testId = input<string>();
  /** Puts `cdkFocusInitial` on the input (dialogs). */
  readonly initialFocus = input(false);

  protected readonly shown = signal(false);

  protected errorMessage(): string | null {
    const control = this.control();
    const messages = this.errorMessages();
    const key = Object.keys(messages).find((k) => control.hasError(k));
    return key === undefined ? null : messages[key];
  }
}
