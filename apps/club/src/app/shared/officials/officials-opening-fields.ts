import {
  Component,
  DestroyRef,
  computed,
  forwardRef,
  inject,
  input,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  NG_VALIDATORS,
  NG_VALUE_ACCESSOR,
  NonNullableFormBuilder,
  ReactiveFormsModule,
  type AbstractControl,
  type ControlValueAccessor,
  type ValidationErrors,
  type Validator,
} from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { ErrorStateMatcher } from '@angular/material/core';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { OFFICIALS_LEAD_DAYS, clubNow } from '@pumas/shared-contracts';
import { openingHint } from './officials-display';

let nextId = 0;

/**
 * « Ouvrir aux officiels » block, shared by the officials tab and the match
 * dialog. Form component whose value is a number of days before the start:
 * `0` for « Ouvrir maintenant », `null` while the typed delay is invalid (a
 * typed `0` is not « at once »). It brings its own validator.
 */
@Component({
  selector: 'app-officials-opening-fields',
  imports: [
    MatButtonModule,
    MatCheckboxModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    ReactiveFormsModule,
  ],
  templateUrl: './officials-opening-fields.html',
  styleUrl: './officials-opening-fields.scss',
  providers: [
    {
      provide: NG_VALUE_ACCESSOR,
      useExisting: forwardRef(() => OfficialsOpeningFields),
      multi: true,
    },
    {
      provide: NG_VALIDATORS,
      useExisting: forwardRef(() => OfficialsOpeningFields),
      multi: true,
    },
  ],
})
export class OfficialsOpeningFields implements ControlValueAccessor, Validator {
  private readonly fb = inject(NonNullableFormBuilder);
  private readonly destroyRef = inject(DestroyRef);

  /** Start of the match (club local time), `null` while not known. */
  readonly startsAt = input<string | null>(null);

  protected readonly bounds = OFFICIALS_LEAD_DAYS;
  protected readonly errorId = `opening-error-${nextId++}`;
  protected readonly form = this.fb.group({
    days: this.fb.control<number | null>(OFFICIALS_LEAD_DAYS.default),
    now: false,
  });
  private readonly state = signal({
    days: this.form.controls.days.value,
    now: false,
    disabled: false,
  });

  protected readonly now = computed(() => this.state().now);
  /** Days typed within the bounds, `null` otherwise. */
  private readonly typed = computed(() => validDays(this.state().days));
  protected readonly invalid = computed(
    () => !this.now() && this.typed() === null,
  );
  protected readonly errors: ErrorStateMatcher = {
    isErrorState: () => this.invalid(),
  };
  private readonly value = computed(() => (this.now() ? 0 : this.typed()));
  protected readonly hint = computed((): string | null => {
    const startsAt = this.startsAt();
    const days = this.value();
    // « At once » needs no start.
    return days === null || (days > 0 && startsAt === null)
      ? null
      : openingHint(startsAt ?? '', days, clubNow());
  });

  private onChange: (value: number | null) => void = () => undefined;
  private onTouched: () => void = () => undefined;

  constructor() {
    this.form.valueChanges
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => {
        this.sync();
        this.onChange(this.value());
      });
    // The delay only counts while « Ouvrir maintenant » is not ticked.
    this.form.controls.now.valueChanges
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.enableDays());
  }

  protected canStep(delta: -1 | 1): boolean {
    const { now, disabled, days } = this.state();
    if (now || disabled) return false;
    return delta < 0
      ? Number(days) > this.bounds.min
      : Number(days) < this.bounds.max;
  }

  protected step(delta: -1 | 1): void {
    const control = this.form.controls.days;
    const days = Math.round(Number(control.value)) || 0;
    control.setValue(
      Math.min(this.bounds.max, Math.max(this.bounds.min, days + delta)),
    );
    this.onTouched();
  }

  protected touched(): void {
    this.onTouched();
  }

  private sync(): void {
    const { days, now } = this.form.getRawValue();
    this.state.set({ days, now, disabled: this.form.disabled });
  }

  private enableDays(): void {
    const { days, now } = this.form.controls;
    if (now.value) {
      // A delay left invalid would come back when the box is unticked.
      if (validDays(days.value) === null)
        days.setValue(OFFICIALS_LEAD_DAYS.default, { emitEvent: false });
      days.disable({ emitEvent: false });
    } else if (this.form.enabled) days.enable({ emitEvent: false });
  }

  writeValue(value: number | null): void {
    this.form.setValue(
      {
        days: value === 0 ? OFFICIALS_LEAD_DAYS.default : value,
        now: value === 0,
      },
      { emitEvent: false },
    );
    this.enableDays();
    this.sync();
  }

  validate(control: AbstractControl<number | null>): ValidationErrors | null {
    return control.value === null ? { leadDays: true } : null;
  }

  registerOnChange(fn: (value: number | null) => void): void {
    this.onChange = fn;
  }

  registerOnTouched(fn: () => void): void {
    this.onTouched = fn;
  }

  setDisabledState(disabled: boolean): void {
    if (disabled) this.form.disable({ emitEvent: false });
    else {
      this.form.enable({ emitEvent: false });
      this.enableDays();
    }
    this.sync();
  }
}

function validDays(days: number | null): number | null {
  return days !== null &&
    Number.isInteger(days) &&
    days >= OFFICIALS_LEAD_DAYS.min &&
    days <= OFFICIALS_LEAD_DAYS.max
    ? days
    : null;
}
