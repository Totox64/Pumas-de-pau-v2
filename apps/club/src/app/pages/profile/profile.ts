import { Component, computed, inject, signal, viewChild } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  FormGroupDirective,
  NonNullableFormBuilder,
  ReactiveFormsModule,
  Validators,
  type AbstractControl,
  type ValidationErrors,
} from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatDialog } from '@angular/material/dialog';
import {
  AUTH_ERROR_CODES,
  ageAt,
  isMinorAt,
  validBirthDate,
  type ChildDto,
  type ProfileDto,
  type UpdateProfileRequest,
} from '@pumas/shared-contracts';
import { AuthService } from '../../core/auth/auth.service';
import { apiErrorCode, isUnauthorized } from '../../core/http/api-error';
import { SnackService } from '../../shared/snack-bar/snack.service';
import { ProfileService } from '../../core/profile/profile.service';
import { ContactDetailsFields } from '../../shared/contact-details/contact-details-fields';
import {
  contactDetailsForm,
  enteredContactGroup,
  parentContactsOf,
  sameContactDetails,
  toContactDetails,
} from '../../shared/contact-details/contact-details-form';
import { Page } from '../../shared/page/page';
import { PasswordField } from '../../shared/password-field/password-field';
import { openConfirmDialog } from '../../shared/dialog/confirm-dialog';
import { minorConfirmation } from './minor-confirmation';
import { PasswordChange } from './password-change';
import { ProfileChildren } from './profile-children';
import { ProfileClubInfo } from './profile-club-info';
import { ProfileParents } from './profile-parents';
import { notBlank } from './child-validators';
import { flagField } from './server-refusal';

/** UX validator aligned with the contract's `validBirthDate` (the server is authoritative). */
function birthDateValidator(
  control: AbstractControl<string>,
): ValidationErrors | null {
  return control.value && validBirthDate(control.value) === null
    ? { birthDate: true }
    : null;
}

/** Same normalisation as the server's `validEmail`, for change detection only. */
function normalizedEmail(email: string): string {
  return email.trim().toLowerCase();
}

/**
 * "Mon profil" page (/profil, spec §3.2, §3.3, §3.5, design
 * `pages-mon-profil`): the signed-in account edits its identity and email in a
 * single `PUT /profil` (full replacement, DT-032), and reads the
 * club-managed data and changes its password in the right-hand column (one column in compact). Age and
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
    ContactDetailsFields,
    Page,
    PasswordChange,
    PasswordField,
    ProfileChildren,
    ProfileClubInfo,
    ProfileParents,
  ],
  templateUrl: './profile.html',
  styleUrl: './profile.scss',
})
export class Profile {
  private readonly profileService = inject(ProfileService);
  private readonly auth = inject(AuthService);
  private readonly fb = inject(NonNullableFormBuilder);
  private readonly snack = inject(SnackService);
  private readonly dialog = inject(MatDialog);
  /** Absent until the profile is loaded (the form lives under `@if`). */
  private readonly formDirective = viewChild(FormGroupDirective);

  protected readonly profile = signal<ProfileDto | null>(null);
  protected readonly loadFailed = signal(false);
  protected readonly saving = signal(false);
  /** The adult → minor confirmation is open. */
  private confirming = false;
  /** Refusal without a field of its own (banner at the top of the form). */
  protected readonly saveError = signal<string | null>(null);
  /** The typed email differs from the saved one: the current password is required. */
  protected readonly emailChanged = signal(false);
  protected readonly currentPasswordHint =
    "Requis pour changer d'email. Le nouvel email sert d'identifiant dès l'enregistrement.";
  protected readonly currentPasswordErrors = {
    incorrect: 'Mot de passe actuel incorrect.',
    required: 'Le mot de passe actuel est requis.',
  };

  /** Saved contacts coming from a parent: a contact added but not saved does not move them. */
  protected readonly parentContacts = computed(() =>
    parentContactsOf(this.profile()?.contactDetails),
  );

  protected readonly form = this.fb.group({
    firstName: ['', [Validators.required, notBlank]],
    lastName: ['', [Validators.required, notBlank]],
    birthDate: ['', [Validators.required, birthDateValidator]],
    email: ['', [Validators.required, Validators.email]],
    contactDetails: contactDetailsForm(this.fb, null),
    currentPassword: this.fb.control(
      { value: '', disabled: true },
      Validators.required,
    ),
  });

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

  protected load(): void {
    this.loadFailed.set(false);
    this.profileService.get().subscribe({
      next: (profile) => this.show(profile),
      error: (err: unknown) => {
        if (!isUnauthorized(err)) this.loadFailed.set(true);
      },
    });
  }

  /**
   * A child was created or saved: puts it in the list as the server rendered
   * it, a new one first (most recent link). The profile form is left alone,
   * so an identity edit in progress is not reset.
   */
  protected upsertChild(child: ChildDto): void {
    const known = this.profile()?.children.some((c) => c.id === child.id);
    this.profile.update((current) => {
      if (!current) return current;
      return {
        ...current,
        children: known
          ? current.children.map((c) => (c.id === child.id ? child : c))
          : [child, ...current.children],
      };
    });
    if (!known) this.showParentRole();
  }

  /**
   * A new child gives the account the role « Parent »: refreshes the session
   * (menu, navigation) and reports its roles, the profile form left alone. A
   * failed refresh replays the previous user, without the role: nothing moves.
   */
  private showParentRole(): void {
    this.auth.refresh().subscribe((user) => {
      if (!user?.roles.includes('parent')) return;
      this.profile.update((current) =>
        current ? { ...current, roles: user.roles } : current,
      );
    });
  }

  /**
   * The children changed otherwise on the server: reloads the list only,
   * leaving the profile form alone as {@link upsertChild} does.
   */
  protected refreshChildren(): void {
    this.profileService.get().subscribe({
      next: ({ children }) =>
        this.profile.update((current) =>
          current ? { ...current, children } : current,
        ),
      error: (err: unknown) => {
        if (isUnauthorized(err)) return;
        this.snack.show({
          kind: 'error',
          message: 'Actualisation de la liste impossible, réessayez plus tard.',
          closable: true,
          duration: 8000,
        });
      },
    });
  }

  protected save(): void {
    if (this.form.pristine || this.form.invalid) return;
    if (this.saving() || this.confirming) return;
    const { birthDate } = this.form.getRawValue();
    if (this.profile()?.minor || !isMinorAt(birthDate)) {
      this.submit();
      return;
    }
    // The server refuses it (`HAS_CHILDREN_FORBIDDEN`): no confirmation of an
    // irreversible change that cannot happen.
    if (this.profile()?.children.length) {
      flagField(this.form.controls.birthDate, 'hasChildren');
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

  /** `PUT /profil` with the form as it stands (full replacement of the identity). */
  private submit(): void {
    this.saving.set(true);
    this.saveError.set(null);
    this.profileService.update(this.requestBody()).subscribe({
      next: (profile) => {
        this.saving.set(false);
        this.show(profile);
        this.snack.show({
          kind: 'success',
          message: 'Profil enregistré.',
          duration: 4000,
        });
        // The account menu shows the email: refresh the session state.
        this.auth.refresh().subscribe();
      },
      error: (err: unknown) => {
        this.saving.set(false);
        if (!isUnauthorized(err)) this.showRefusal(err);
      },
    });
  }

  /**
   * Displays a (re)loaded or saved profile and resets the form onto it.
   */
  private show(profile: ProfileDto): void {
    this.profile.set(profile);
    // Entered contacts: the array gets the saved length before the reset.
    const contacts = this.form.controls.contactDetails.controls.enteredContacts;
    contacts.clear({ emitEvent: false });
    for (const contact of profile.contactDetails.enteredContacts) {
      contacts.push(enteredContactGroup(this.fb, contact), {
        emitEvent: false,
      });
    }
    const value = {
      firstName: profile.firstName,
      lastName: profile.lastName,
      birthDate: profile.birthDate,
      email: profile.email,
      contactDetails: contactDetailsForm(
        this.fb,
        profile.contactDetails,
      ).getRawValue(),
      currentPassword: '',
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

  /**
   * Only the self-editable fields; `currentPassword` only on an email change.
   * `contactDetails` only when it differs from the last loaded or saved
   * profile: absent leaves the stored group alone (DT-070), so details a
   * parent entered meanwhile are not overwritten by an untouched form.
   */
  private requestBody(): UpdateProfileRequest {
    const raw = this.form.getRawValue();
    const contactDetails = toContactDetails(raw.contactDetails);
    const saved = this.profile()?.contactDetails;
    const contactsChanged =
      !saved || !sameContactDetails(contactDetails, saved);
    return {
      firstName: raw.firstName.trim(),
      lastName: raw.lastName.trim(),
      birthDate: raw.birthDate,
      email: raw.email.trim(),
      ...(contactsChanged ? { contactDetails } : {}),
      ...(this.emailChanged() ? { currentPassword: raw.currentPassword } : {}),
    };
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
      case AUTH_ERROR_CODES.HAS_CHILDREN_FORBIDDEN:
        flagField(birthDate, 'hasChildren');
        break;
      default:
        this.saveError.set('Enregistrement impossible, réessayez plus tard.');
    }
  }
}
