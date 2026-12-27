import {
  Component,
  ViewEncapsulation,
  computed,
  effect,
  input,
  model,
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import type { ErrorStateMatcher } from '@angular/material/core';
import { MatDivider } from '@angular/material/divider';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatSelectModule } from '@angular/material/select';
import { INVITABLE_ROLES, type InvitableRole } from '@pumas/shared-contracts';
import { ROLE_DISPLAY_ORDER, roleLabel } from '../../core/auth/role-label';

/** Value of the « Tous » option: a shortcut of the screen, never sent. */
const ALL = '*';
const ROLE_PREFIX = 'role:';

const ROLES: readonly InvitableRole[] = ROLE_DISPLAY_ORDER.filter(
  (role): role is InvitableRole =>
    (INVITABLE_ROLES as readonly string[]).includes(role),
);

/**
 * The single field of the participants of an « Autre » event: teams, then, for
 * the board, roles. « Tous » checks or empties everything and shows a dash when
 * only part is checked. The menu opens outside the component, hence the global
 * styles, all under its own classes.
 */
@Component({
  selector: 'app-event-participants-field',
  imports: [
    ReactiveFormsModule,
    MatDivider,
    MatFormFieldModule,
    MatSelectModule,
  ],
  template: `
    <mat-form-field appearance="outline" subscriptSizing="dynamic">
      <mat-label>{{
        rolesOffered() ? 'Équipes et rôles' : 'Équipes'
      }}</mat-label>
      <mat-select
        multiple
        required
        panelClass="participants-panel"
        [formControl]="control"
        [errorStateMatcher]="errors"
      >
        <mat-select-trigger>{{ summary() }}</mat-select-trigger>
        <mat-option
          [value]="all"
          [class.participants__all--partial]="partial()"
          [attr.aria-checked]="partial() ? 'mixed' : null"
          >{{ rolesOffered() ? 'Tous' : 'Toutes mes équipes' }}</mat-option
        >
        <mat-divider />
        @if (rolesOffered()) {
          <mat-optgroup label="Équipes">
            @for (team of teams(); track team.id) {
              <mat-option [value]="team.id">{{ team.name }}</mat-option>
            }
          </mat-optgroup>
          <mat-divider />
          <mat-optgroup label="Rôles">
            <span class="participants__note">tous les comptes du rôle</span>
            @for (role of roleOptions; track role.value) {
              <mat-option [value]="role.value">{{ role.label }}</mat-option>
            }
          </mat-optgroup>
        } @else {
          @for (team of teams(); track team.id) {
            <mat-option [value]="team.id">{{ team.name }}</mat-option>
          }
        }
      </mat-select>
      @if (error(); as message) {
        <mat-error>{{ message }}</mat-error>
      }
    </mat-form-field>
  `,
  styles: `
    app-event-participants-field {
      display: block;
    }
    app-event-participants-field mat-form-field {
      width: 100%;
    }
    .participants-panel.mat-mdc-select-panel {
      max-height: min(700px, 80vh);
      --mat-pseudo-checkbox-full-selected-icon-color: var(--black);
      --mat-pseudo-checkbox-full-selected-checkmark-color: var(--white);
    }
    /* The whole list on a tall screen: 44 px, the mobile touch minimum. */
    .participants-panel .mat-mdc-option {
      min-height: 44px;
    }
    .participants-panel .mat-mdc-optgroup-label {
      min-height: 32px;
    }
    .participants-panel .mat-divider {
      margin: var(--space-1) 0;
    }
    .participants-panel .participants__note {
      margin-left: var(--space-2);
      font: var(--mat-sys-body-small);
      color: var(--grey-400);
    }
    .participants__all--partial .mat-pseudo-checkbox {
      background: var(--black);
      border-color: var(--black);
    }
    .participants__all--partial .mat-pseudo-checkbox::after {
      content: '';
      position: absolute;
      top: 6px;
      left: 2px;
      width: 10px;
      height: 0;
      border: 0;
      border-bottom: 2px solid var(--white);
      opacity: 1;
      transform: none;
    }
  `,
  encapsulation: ViewEncapsulation.None,
})
export class EventParticipantsField {
  /** The teams offered: all of the club for the board, theirs for a coach. */
  readonly teams =
    input.required<readonly { readonly id: string; readonly name: string }[]>();
  readonly rolesOffered = input.required<boolean>();
  /** What is missing, shown at once; `null` when the choice is complete. */
  readonly error = input<string | null>(null);
  readonly teamIds = model.required<readonly string[]>();
  readonly roles = model.required<readonly InvitableRole[]>();

  protected readonly all = ALL;
  protected readonly roleOptions = ROLES.map((role) => ({
    value: ROLE_PREFIX + role,
    label: roleLabel(role),
  }));
  protected readonly control = new FormControl<string[]>([], {
    nonNullable: true,
  });
  protected readonly errors: ErrorStateMatcher = {
    isErrorState: () => this.error() !== null,
  };
  private readonly value = toSignal(this.control.valueChanges, {
    initialValue: this.control.value,
  });

  private readonly offered = computed(() => [
    ...this.teams().map((team) => team.id),
    ...(this.rolesOffered() ? this.roleOptions.map((r) => r.value) : []),
  ]);
  private readonly checked = computed(() => [
    ...this.teamIds(),
    ...this.roles().map((role) => ROLE_PREFIX + role),
  ]);
  private readonly complete = computed(() => {
    const checked = this.checked();
    const offered = this.offered();
    return offered.length > 0 && offered.every((v) => checked.includes(v));
  });
  protected readonly partial = computed(
    () => !this.complete() && this.value().some((v) => v !== ALL),
  );
  protected readonly summary = computed(() => {
    if (this.complete() && this.rolesOffered()) return 'Tous';
    const teams = this.teams()
      .filter((team) => this.teamIds().includes(team.id))
      .map((team) => team.name);
    const roles = ROLES.filter((role) => this.roles().includes(role)).map(
      roleLabel,
    );
    return [teams.join(', '), roles.join(', ')].filter(Boolean).join(' · ');
  });

  constructor() {
    effect(() => this.show(this.checked(), this.complete()));
    this.control.valueChanges
      .pipe(takeUntilDestroyed())
      .subscribe((value) => this.pick(value));
  }

  private show(checked: readonly string[], complete: boolean): void {
    const next = complete ? [ALL, ...checked] : [...checked];
    this.control.setValue(next, { emitEvent: true, onlySelf: true });
  }

  /**
   * « Tous » checked or unchecked by the user differs from the state the other
   * boxes give it: everything is then checked, or emptied.
   */
  private pick(value: readonly string[]): void {
    const complete = this.complete();
    const toggled = value.includes(ALL) !== complete;
    const next = toggled
      ? complete
        ? []
        : this.offered()
      : value.filter((v) => v !== ALL);
    const before = this.checked();
    if (next.length === before.length && next.every((v) => before.includes(v)))
      return;
    this.teamIds.set(
      this.teams()
        .map((team) => team.id)
        .filter((id) => next.includes(id)),
    );
    this.roles.set(ROLES.filter((role) => next.includes(ROLE_PREFIX + role)));
    this.show(this.checked(), this.complete());
  }
}
