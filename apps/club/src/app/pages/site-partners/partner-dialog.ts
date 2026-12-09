import { Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { MatButton } from '@angular/material/button';
import type { ErrorStateMatcher } from '@angular/material/core';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIcon } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import {
  isPartnerGroupKey,
  normalizePartnerName,
  normalizePartnerUrl,
  partnerLogoExtensionOf,
  type PartnerDto,
} from '@pumas/shared-contracts';
import {
  PartnersService,
  type PartnerInput,
} from '../../core/site-content/partners.service';
import type {
  DialogAction,
  DialogCancelAction,
} from '../../shared/dialog/dialog-action';
import { DialogFrame } from '../../shared/dialog/dialog-frame';
import { ChoiceCards, type ChoiceCard } from '../../shared/dialog/choice-cards';
import { PARTNER_GROUP_TITLES } from './partner-groups';
import {
  PARTNER_LOGO_ACCEPT,
  isPartnerListStale,
  logoFileMeta,
  partnerFailureMessage,
  partnerLogoError,
  partnerNameError,
  partnerUrlError,
} from './partner-messages';

export interface PartnerDialogData {
  /** The partner to edit; absent on create. */
  readonly partner?: PartnerDto;
  /**
   * Called when a refusal shows the page's list is stale (partner deleted
   * elsewhere, limit reached): the dialog shows the refusal, the page
   * reloads once it closes.
   */
  readonly onStale?: () => void;
}

const GROUP_OPTIONS: readonly ChoiceCard[] = PARTNER_GROUP_TITLES.map(
  ({ key, title }) => ({ key, label: title }),
);

/**
 * Create and edit dialog of a partner (design board 06): name, link, group
 * (radio cards, none checked on create) and logo with its preview, validated
 * while typing by the contract. Like `DocumentNameDialog`, it runs the
 * operation itself: it stays open while sending (controls frozen, no
 * Escape), keeps the input on a refusal shown in a banner, and closes with
 * `true` once saved.
 */
@Component({
  selector: 'app-partner-dialog',
  imports: [
    ChoiceCards,
    DialogFrame,
    ReactiveFormsModule,
    MatButton,
    MatFormFieldModule,
    MatIcon,
    MatInputModule,
  ],
  templateUrl: './partner-dialog.html',
  styleUrl: './partner-dialog.scss',
})
export class PartnerDialog {
  private readonly data = inject<PartnerDialogData>(MAT_DIALOG_DATA);
  private readonly ref =
    inject<MatDialogRef<PartnerDialog, boolean>>(MatDialogRef);
  private readonly service = inject(PartnersService);

  private readonly partner = this.data.partner;
  protected readonly editing = this.partner !== undefined;
  protected readonly accept = PARTNER_LOGO_ACCEPT;
  protected readonly groupOptions = GROUP_OPTIONS;

  protected readonly name = new FormControl(this.partner?.name ?? '', {
    nonNullable: true,
    validators: (control) =>
      partnerNameError(control.value) === null ? null : { name: true },
  });
  protected readonly url = new FormControl(this.partner?.url ?? '', {
    nonNullable: true,
    validators: (control) =>
      partnerUrlError(control.value) === null ? null : { url: true },
  });
  private readonly nameValue = toSignal(this.name.valueChanges, {
    initialValue: this.name.value,
  });
  private readonly urlValue = toSignal(this.url.valueChanges, {
    initialValue: this.url.value,
  });
  protected readonly nameError = computed(() =>
    partnerNameError(this.nameValue()),
  );
  protected readonly urlError = computed(() =>
    partnerUrlError(this.urlValue()),
  );
  /**
   * Validation while typing: an invalid field shows its message once edited,
   * not on opening an empty create dialog.
   */
  protected readonly liveErrors: ErrorStateMatcher = {
    isErrorState: (control) =>
      !!control?.invalid && (control.dirty || control.touched),
  };

  /** '' until a card is picked: no group is checked on create. */
  protected readonly group = signal<string>(this.partner?.group ?? '');
  /** The logo chosen in this dialog; the current one stays without it. */
  protected readonly logo = signal<File | undefined>(undefined);
  /** Object URL of {@link logo}, revoked when replaced or on close. */
  private readonly chosenSrc = signal<string | null>(null);
  protected readonly logoError = signal<string | null>(null);
  protected readonly previewSrc = computed(
    () =>
      this.chosenSrc() ??
      (this.partner ? this.service.logoSrc(this.partner.logoFileName) : null),
  );
  protected readonly logoStatus = computed(() => {
    const chosen = this.logo();
    if (chosen) return logoFileMeta(chosen);
    const extension =
      this.partner && partnerLogoExtensionOf(this.partner.logoFileName);
    return extension ? `Logo actuel · ${extension.toUpperCase()}` : null;
  });
  protected readonly previewAlt = computed(() => {
    const name = this.nameValue().trim();
    return name ? `Aperçu du logo de ${name}` : 'Aperçu du logo';
  });

  protected readonly sending = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly canSave = computed(
    () =>
      !this.sending() &&
      this.nameError() === null &&
      this.urlError() === null &&
      isPartnerGroupKey(this.group()) &&
      (this.editing || this.logo() !== undefined),
  );

  protected readonly cancelAction = computed<DialogCancelAction>(() => ({
    testId: 'cancel',
    disabled: this.sending(),
    run: () => this.cancel(),
  }));
  protected readonly primaryAction = computed<DialogAction>(() => ({
    label: this.sending() ? 'Envoi en cours…' : 'Enregistrer',
    testId: 'submit',
    disabled: !this.canSave(),
    busy: this.sending(),
    run: () => this.send(),
  }));

  constructor() {
    inject(DestroyRef).onDestroy(() => this.revokeChosen());
  }

  /** A refused file leaves the previous logo (and its preview) in place. */
  protected onLogoChosen(event: Event): void {
    const input = event.target as HTMLInputElement;
    const chosen = input.files?.[0];
    input.value = '';
    if (!chosen) return;
    const refusal = partnerLogoError(chosen);
    this.logoError.set(refusal);
    if (refusal) return;
    this.revokeChosen();
    this.logo.set(chosen);
    this.chosenSrc.set(URL.createObjectURL(chosen));
  }

  protected send(): void {
    if (!this.canSave()) return;
    const name = normalizePartnerName(this.name.value);
    const url = normalizePartnerUrl(this.url.value);
    const group = this.group();
    if (name === null || url === null || !isPartnerGroupKey(group)) return;
    const logo = this.logo();
    const input: PartnerInput = { name, url, group, logo };
    this.setSending(true);
    this.error.set(null);
    const request = this.partner
      ? this.service.update(this.partner.id, input)
      : this.service.create(input);
    request.subscribe({
      complete: () => this.ref.close(true),
      error: (err: unknown) => {
        if (isPartnerListStale(err)) this.data.onStale?.();
        this.setSending(false);
        this.error.set(
          partnerFailureMessage(err, {
            logoExtension: logo
              ? (partnerLogoExtensionOf(logo.name) ?? undefined)
              : undefined,
          }),
        );
      },
    });
  }

  protected cancel(): void {
    this.ref.close(false);
  }

  private revokeChosen(): void {
    const src = this.chosenSrc();
    if (src) URL.revokeObjectURL(src);
    this.chosenSrc.set(null);
  }

  /**
   * While sending, Escape and the backdrop cannot close the dialog: the page
   * would otherwise miss a change the server already applied.
   */
  private setSending(sending: boolean): void {
    this.sending.set(sending);
    this.ref.disableClose = sending;
    for (const control of [this.name, this.url]) {
      if (sending) control.disable();
      else control.enable();
    }
  }
}
