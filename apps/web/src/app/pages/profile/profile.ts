import { Component, computed, inject, signal, viewChild } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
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
import {
  AUTH_ERROR_CODES,
  MAX_GUARDIANS,
  diplomaByCode,
  isValidPhone,
  validBirthDate,
  type ProfileDto,
  type UpdateProfileRequest,
} from '@pumas/shared-contracts';
import { AuthService } from '../../core/auth/auth.service';
import { orderedRoleLabels } from '../../core/auth/role-label';
import { apiErrorCode } from '../../core/http/api-error';
import { ProfileService } from '../../core/profile/profile.service';
import { Page } from '../../shared/page/page';
import { PasswordChange } from './password-change';
import {
  VALIDITY_LABELS,
  formatIsoDate,
} from '../../shared/officials/officials-display';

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

/** Read-only diploma line of the "club information" section. */
interface DiplomaLine {
  readonly code: string;
  readonly label: string;
  readonly obtainedAt: string;
  readonly validity: string;
  readonly expiresAt: string | null;
}

/**
 * "Mon profil" page (/profil, spec §3.2, §3.3, §3.5): the signed-in account
 * edits its identity, email and (minors only) guardian contacts in a single
 * `PUT /profil` (full replacement, DT-032), and reads the club-managed data
 * (roles, category, teams, licence, diplomas). Age and "Mineur" come from the
 * saved profile, not from the input in progress.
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
  ],
  templateUrl: './profile.html',
  styleUrl: './profile.scss',
})
export class Profile {
  private readonly profileService = inject(ProfileService);
  private readonly auth = inject(AuthService);
  private readonly fb = inject(NonNullableFormBuilder);

  /** Absent until the profile is loaded (the form lives under `@if`). */
  private readonly formDirective = viewChild(FormGroupDirective);

  protected readonly maxGuardians = MAX_GUARDIANS;
  protected readonly profile = signal<ProfileDto | null>(null);
  protected readonly loadFailed = signal(false);
  protected readonly saving = signal(false);
  protected readonly saved = signal(false);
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

  protected readonly roles = computed(() => {
    const labels = orderedRoleLabels(this.profile()?.roles ?? []);
    return labels.length > 0 ? labels.join(', ') : 'Aucun rôle attribué';
  });
  protected readonly teams = computed(() => {
    const names = (this.profile()?.teams ?? []).map((team) => team.name);
    return names.length > 0 ? names.join(', ') : 'Aucune équipe';
  });
  protected readonly diplomas = computed<readonly DiplomaLine[]>(() =>
    (this.profile()?.diplomas ?? []).map((diploma) => ({
      code: diploma.code,
      label: diplomaByCode(diploma.code).label,
      obtainedAt: diploma.obtainedAt ? formatIsoDate(diploma.obtainedAt) : '',
      validity: VALIDITY_LABELS[diploma.validity],
      expiresAt: diploma.expiresAt ? formatIsoDate(diploma.expiresAt) : null,
    })),
  );

  constructor() {
    this.form.controls.email.valueChanges
      .pipe(takeUntilDestroyed())
      .subscribe((email) => this.syncCurrentPassword(email));
    this.load();
  }

  protected load(): void {
    this.loadFailed.set(false);
    this.profileService.get().subscribe({
      next: (profile) => this.show(profile),
      error: () => this.loadFailed.set(true),
    });
  }

  protected addGuardian(): void {
    if (this.form.controls.guardians.length >= MAX_GUARDIANS) return;
    this.form.controls.guardians.push(guardianGroup(this.fb));
    this.form.markAsDirty();
  }

  protected removeGuardian(index: number): void {
    this.form.controls.guardians.removeAt(index);
    this.form.markAsDirty();
  }

  protected save(): void {
    if (this.form.pristine || this.form.invalid || this.saving()) return;
    this.saving.set(true);
    this.saved.set(false);
    this.saveError.set(null);
    this.profileService.update(this.requestBody()).subscribe({
      next: (profile) => {
        this.saving.set(false);
        this.show(profile);
        this.saved.set(true);
        // The account menu shows the email: refresh the session state.
        this.auth.refresh().subscribe();
      },
      error: (err: unknown) => {
        this.saving.set(false);
        this.saveError.set(this.messageFor(err));
      },
    });
  }

  /**
   * Displays a (re)loaded or saved profile and resets the form onto it. The
   * guardian groups are resized rather than rebuilt, so the rendered contacts
   * keep their DOM.
   */
  private show(profile: ProfileDto): void {
    this.profile.set(profile);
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

  private messageFor(err: unknown): string {
    switch (apiErrorCode(err)) {
      case AUTH_ERROR_CODES.EMAIL_ALREADY_USED:
        return 'Cet email est déjà utilisé.';
      case AUTH_ERROR_CODES.INVALID_CURRENT_PASSWORD:
        return 'Mot de passe actuel incorrect.';
      case AUTH_ERROR_CODES.MINOR_TO_ADULT_FORBIDDEN:
        return 'Seul le bureau peut modifier cette date de naissance. Contactez le bureau du club.';
      default:
        return 'Enregistrement impossible, réessayez plus tard.';
    }
  }
}
