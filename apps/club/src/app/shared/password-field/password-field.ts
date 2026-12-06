import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  inject,
  input,
  signal,
} from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import {
  type FormControl,
  FormGroupDirective,
  FormResetEvent,
  ReactiveFormsModule,
} from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { EMPTY, merge, type Observable, switchMap } from 'rxjs';

/**
 * The club app's single password field (DT-069): a Material outline field
 * with an eye button that shows or masks the input, each field on its own,
 * masked again whenever the component is created or the control is reset.
 * The eye is a toggle button: a fixed label, its state in `aria-pressed`.
 * Pressing it keeps the focus in the input: no blur, so the field is not
 * marked touched mid-typing and the mobile keyboard stays open. Shown as
 * text, the input stays out of spell checking, autocorrect and
 * autocapitalization, like a masked one. It binds the page's own control, so
 * Material's error state (touched or parent form submitted) and its required
 * marker (from `Validators.required`) stay those of a plain field. Errors
 * carried by the form (e.g. a confirmation mismatch) stay on the page.
 *
 * Being `OnPush`, it checks its view again on every event of the control and
 * on the parent form's submission: Material reads both in `MatInput`'s
 * `ngDoCheck`, which a plain field in the page gets from the page's checks.
 */
@Component({
  selector: 'app-password-field',
  changeDetection: ChangeDetectionStrategy.OnPush,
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
        spellcheck="false"
        autocorrect="off"
        autocapitalize="none"
        [attr.data-testid]="testId() ?? null"
        [attr.cdkFocusInitial]="initialFocus() ? '' : null"
      />
      <button
        mat-icon-button
        matSuffix
        type="button"
        data-testid="toggle-password"
        [disabled]="control().disabled"
        aria-label="Afficher le mot de passe"
        [attr.aria-pressed]="shown()"
        (mousedown)="$event.preventDefault()"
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

  constructor() {
    const changeDetector = inject(ChangeDetectorRef);
    const submissions: Observable<unknown> =
      inject(FormGroupDirective, { optional: true })?.ngSubmit ?? EMPTY;
    merge(
      toObservable(this.control).pipe(switchMap((control) => control.events)),
      submissions,
    )
      .pipe(takeUntilDestroyed())
      .subscribe((event) => {
        if (event instanceof FormResetEvent) {
          this.shown.set(false);
        }
        changeDetector.markForCheck();
      });
  }

  protected errorMessage(): string | null {
    const control = this.control();
    const messages = this.errorMessages();
    const key = Object.keys(messages).find((k) => control.hasError(k));
    return key === undefined ? null : messages[key];
  }
}
