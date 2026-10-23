import { BreakpointObserver, Breakpoints } from '@angular/cdk/layout';
import {
  Component,
  DestroyRef,
  ElementRef,
  Injector,
  afterNextRender,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import {
  FormGroupDirective,
  NonNullableFormBuilder,
  ReactiveFormsModule,
  Validators,
  type AbstractControl,
  type FormGroup,
  type ValidationErrors,
} from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatDialog } from '@angular/material/dialog';
import { MatSnackBar } from '@angular/material/snack-bar';
import { Router } from '@angular/router';
import {
  AUTH_ERROR_CODES,
  MAX_GUARDIANS,
  ageAt,
  isMinorAt,
  isValidPhone,
  validBirthDate,
  type ProfileDto,
  type UpdateProfileRequest,
} from '@pumas/shared-contracts';
import { map } from 'rxjs';
import { AuthService } from '../../core/auth/auth.service';
import { loginRedirect } from '../../core/auth/safe-return-path';
import { apiErrorCode, isUnauthorized } from '../../core/http/api-error';
import { ProfileService } from '../../core/profile/profile.service';
import { Page } from '../../shared/page/page';
import { openConfirmDialog } from '../../shared/dialog/confirm-dialog';
import { minorConfirmation } from './minor-confirmation';
import { PasswordChange } from './password-change';
import { ProfileClubInfo } from './profile-club-info';
import { flagField } from './server-refusal';

/** UX validator aligned with the contract's `validBirthDate` (the server is authoritative). */
function birthDateValidator(
  control: AbstractControl<string>,
): ValidationErrors | null {
  return control.value && validBirthDate(control.value) === null
    ? { birthDate: true }
    : null;
}

/** `required` that also rejects whitespace-only input (the server trims). */
function notBlank(control: AbstractControl<string>): ValidationErrors | null {
  return control.value.trim() === '' ? { required: true } : null;
}

/** Optional phone: blank passes, otherwise the contract's `isValidPhone`. */
function phoneValidator(
  control: AbstractControl<string>,
): ValidationErrors | null {
  return control.value.trim() !== '' && !isValidPhone(control.value)
    ? { phone: true }
    : null;
}

/** A guardian needs a phone or an email (either one may be blank). */
function phoneOrEmail(group: AbstractControl): ValidationErrors | null {
  const { phone, email } = (group as FormGroup).getRawValue() as {
    phone: string;
    email: string;
  };
  return phone.trim() === '' && email.trim() === ''
    ? { phoneOrEmail: true }
    : null;
}

function guardianGroup(fb: NonNullableFormBuilder) {
  return fb.group(
    {
      firstName: ['', [Validators.required, notBlank]],
      lastName: ['', [Validators.required, notBlank]],
      phone: ['', [phoneValidator]],
      email: ['', [Validators.email]],
    },
    { validators: phoneOrEmail },
  );
}

type GuardianGroup = ReturnType<typeof guardianGroup>;

/** Same normalisation as the server's `validEmail`, for change detection only. */
function normalizedEmail(email: string): string {
  return email.trim().toLowerCase();
}

function blankToNull(value: string): string | null {
  const trimmed = value.trim();
  return trimmed === '' ? null : trimmed;
}

/** Collapsed contact line (compact layout): "Marie Aguirre", "06 … · marie@…". */
interface GuardianSummary {
  readonly name: string;
  readonly contact: string;
}

/**
 * "Mon profil" page (/profil, spec §3.2, §3.3, §3.5, design
 * `pages-mon-profil`): the signed-in account edits its identity, email and
 * (minors only) guardian contacts in a single `PUT /profil` (full
 * replacement, DT-032), and reads the club-managed data and changes its
 * password in the right-hand column (one column in compact). Age and
 * "Mineur" come from the saved profile, not from the input in progress.
 * Server refusals land on their field when they have one, otherwise in a
 * banner at the top of the form; success is a non-blocking snack bar.
 */
@Component({
  selector: 'app-profile',
  imports: [
    ReactiveFormsModule,
    MatButtonModule,
    MatCardModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    Page,
    PasswordChange,
    ProfileClubInfo,
  ],
  templateUrl: './profile.html',
  styleUrl: './profile.scss',
})
export class Profile {
  private readonly profileService = inject(ProfileService);
  private readonly auth = inject(AuthService);
  private readonly fb = inject(NonNullableFormBuilder);
  private readonly snackBar = inject(MatSnackBar);
  private readonly dialog = inject(MatDialog);
  private readonly router = inject(Router);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);
  /**
   * Requests are not tied to the page lifetime (aborting a save in flight
   * would lose it), but a late 401 must not navigate away from wherever the
   * user went.
   */
  private readonly destroyRef = inject(DestroyRef);

  /** Absent until the profile is loaded (the form lives under `@if`). */
  private readonly formDirective = viewChild(FormGroupDirective);

  protected readonly maxGuardians = MAX_GUARDIANS;
  protected readonly profile = signal<ProfileDto | null>(null);
  protected readonly loadFailed = signal(false);
  protected readonly saving = signal(false);
  /** The adult → minor confirmation is open. */
  private confirming = false;
  /** Refusal without a field of its own (banner at the top of the form). */
  protected readonly saveError = signal<string | null>(null);
  /** The typed email differs from the saved one: the current password is required. */
  protected readonly emailChanged = signal(false);

  protected readonly form = this.fb.group({
    firstName: ['', [Validators.required, notBlank]],
    lastName: ['', [Validators.required, notBlank]],
    birthDate: ['', [Validators.required, birthDateValidator]],
    email: ['', [Validators.required, Validators.email]],
    currentPassword: this.fb.control(
      { value: '', disabled: true },
      Validators.required,
    ),
    guardians: this.fb.array<GuardianGroup>([]),
  });

  /** Below 960 px (shell compact format): saved contacts start collapsed. */
  protected readonly isCompact = toSignal(
    inject(BreakpointObserver)
      .observe([Breakpoints.XSmall, Breakpoints.Small])
      .pipe(map((result) => result.matches)),
    { initialValue: false },
  );
  /** Contacts opened in compact: added ones, and saved ones the user tapped. */
  private readonly expandedGuardians = signal<ReadonlySet<GuardianGroup>>(
    new Set(),
  );

  constructor() {
    this.form.controls.email.valueChanges
      .pipe(takeUntilDestroyed())
      .subscribe((email) => this.syncCurrentPassword(email));
    // The banner describes the refused input: any edit dismisses it.
    this.form.valueChanges
      .pipe(takeUntilDestroyed())
      .subscribe(() => this.saveError.set(null));
    this.load();
  }

  /** Text next to « Enregistrer »: why it is (in)active. */
  protected saveStatus(): string {
    if (this.saving()) return 'Enregistrement…';
    if (this.form.pristine) return 'Aucune modification';
    return this.form.invalid
      ? 'Complétez les champs signalés'
      : 'Modifications non enregistrées';
  }

  /** Only an untouched, valid contact collapses: an edited one keeps its fields and errors. */
  protected isCollapsed(guardian: GuardianGroup): boolean {
    return (
      this.isCompact() &&
      guardian.pristine &&
      guardian.valid &&
      !this.expandedGuardians().has(guardian)
    );
  }

  /** Opens a contact and moves the focus to its first field (the summary button is gone). */
  protected expand(guardian: GuardianGroup): void {
    this.expandedGuardians.update((open) => new Set(open).add(guardian));
    const index = this.form.controls.guardians.controls.indexOf(guardian);
    afterNextRender(
      () =>
        this.host.nativeElement
          .querySelectorAll('[data-testid="guardian"]')
          [index]?.querySelector('input')
          ?.focus(),
      { injector: this.injector },
    );
  }

  protected summary(guardian: GuardianGroup): GuardianSummary {
    const { firstName, lastName, phone, email } = guardian.getRawValue();
    return {
      name: `${firstName} ${lastName}`.trim(),
      contact: [phone, email]
        .filter((value) => value.trim() !== '')
        .join(' · '),
    };
  }

  protected load(): void {
    this.loadFailed.set(false);
    this.profileService.get().subscribe({
      next: (profile) => this.show(profile),
      error: (err: unknown) =>
        isUnauthorized(err) ? this.signedOut() : this.loadFailed.set(true),
    });
  }

  protected addGuardian(): void {
    if (this.form.controls.guardians.length >= MAX_GUARDIANS) return;
    const guardian = guardianGroup(this.fb);
    this.form.controls.guardians.push(guardian);
    this.expand(guardian);
    this.form.markAsDirty();
  }

  protected removeGuardian(index: number): void {
    this.form.controls.guardians.removeAt(index);
    this.form.markAsDirty();
  }

  protected save(): void {
    if (this.form.pristine || this.form.invalid) return;
    if (this.saving() || this.confirming) return;
    const { birthDate } = this.form.getRawValue();
    if (this.profile()?.minor || !isMinorAt(birthDate)) {
      this.submit();
      return;
    }
    // A second click cannot stack a confirmation; « Enregistrer » stays
    // enabled so the dialog gives the focus back to it.
    this.confirming = true;
    openConfirmDialog(
      this.dialog,
      minorConfirmation(birthDate, ageAt(birthDate)),
    ).subscribe((confirmed) => {
      this.confirming = false;
      if (confirmed) this.submit();
    });
  }

  /** `PUT /profil` with the form as it stands (full replacement). */
  private submit(): void {
    this.saving.set(true);
    this.saveError.set(null);
    this.profileService.update(this.requestBody()).subscribe({
      next: (profile) => {
        this.saving.set(false);
        this.show(profile);
        this.snackBar.open('Profil enregistré.', undefined, { duration: 4000 });
        // The account menu shows the email: refresh the session state.
        this.auth.refresh().subscribe((user) => {
          if (!user) this.leave();
        });
      },
      error: (err: unknown) => {
        this.saving.set(false);
        if (isUnauthorized(err)) this.signedOut();
        else this.showRefusal(err);
      },
    });
  }

  /**
   * Displays a (re)loaded or saved profile and resets the form onto it. The
   * guardian groups are resized rather than rebuilt, so the rendered contacts
   * keep their DOM; every saved contact collapses again in compact.
   */
  private show(profile: ProfileDto): void {
    this.profile.set(profile);
    this.expandedGuardians.set(new Set());
    const guardians = this.form.controls.guardians;
    while (guardians.length > profile.guardians.length) {
      guardians.removeAt(guardians.length - 1, { emitEvent: false });
    }
    while (guardians.length < profile.guardians.length) {
      guardians.push(guardianGroup(this.fb), { emitEvent: false });
    }
    const value = {
      firstName: profile.firstName,
      lastName: profile.lastName,
      birthDate: profile.birthDate,
      email: profile.email,
      currentPassword: '',
      guardians: profile.guardians.map((guardian) => ({
        firstName: guardian.firstName,
        lastName: guardian.lastName,
        phone: guardian.phone ?? '',
        email: guardian.email ?? '',
      })),
    };
    // `resetForm` also clears the directive's `submitted` flag, which would
    // otherwise show every required error right after a save.
    const directive = this.formDirective();
    if (directive) directive.resetForm(value);
    else this.form.reset(value);
  }

  /** Shows (and requires) the current password only when the email really changes. */
  private syncCurrentPassword(email: string): void {
    const saved = this.profile()?.email ?? '';
    const changed = normalizedEmail(email) !== normalizedEmail(saved);
    this.emailChanged.set(changed);
    const control = this.form.controls.currentPassword;
    if (changed && control.disabled) {
      control.enable({ emitEvent: false });
    } else if (!changed && control.enabled) {
      control.reset('', { emitEvent: false });
      control.disable({ emitEvent: false });
    }
  }

  /** Only the self-editable fields; `currentPassword` only on an email change. */
  private requestBody(): UpdateProfileRequest {
    const raw = this.form.getRawValue();
    return {
      firstName: raw.firstName.trim(),
      lastName: raw.lastName.trim(),
      birthDate: raw.birthDate,
      email: raw.email.trim(),
      ...(this.emailChanged() ? { currentPassword: raw.currentPassword } : {}),
      guardians: raw.guardians.map((guardian) => ({
        firstName: guardian.firstName.trim(),
        lastName: guardian.lastName.trim(),
        phone: blankToNull(guardian.phone),
        email: blankToNull(guardian.email),
      })),
    };
  }

  /**
   * The session is gone server side (no global HTTP interceptor in the app):
   * clears its local reflection, then leaves for the login.
   */
  private signedOut(): void {
    this.auth.clearLocalSession();
    this.leave();
  }

  /** Login page, coming back here once signed in again (DT-039). */
  protected leave(): void {
    if (this.destroyRef.destroyed) return;
    void this.router.navigateByUrl(loginRedirect(this.router, '/profil'));
  }

  /**
   * Nothing was saved and the input is kept. A refused field keeps its error
   * (and « Enregistrer » stays inactive) until edited, when its validators
   * run again.
   */
  private showRefusal(err: unknown): void {
    const { email, currentPassword, birthDate } = this.form.controls;
    switch (apiErrorCode(err)) {
      case AUTH_ERROR_CODES.EMAIL_ALREADY_USED:
        flagField(email, 'taken');
        break;
      case AUTH_ERROR_CODES.INVALID_CURRENT_PASSWORD:
        flagField(currentPassword, 'incorrect');
        break;
      case AUTH_ERROR_CODES.MINOR_TO_ADULT_FORBIDDEN:
        flagField(birthDate, 'minorToAdult');
        this.saveError.set(
          'Cette date de naissance vous rendrait majeur. Seul le bureau du club peut faire ce changement : contactez-le.',
        );
        break;
      default:
        this.saveError.set('Enregistrement impossible, réessayez plus tard.');
    }
  }
}
