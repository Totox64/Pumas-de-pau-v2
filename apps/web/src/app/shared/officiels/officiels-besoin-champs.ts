import { Component, DestroyRef, forwardRef, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  NG_VALUE_ACCESSOR,
  NonNullableFormBuilder,
  ReactiveFormsModule,
  type ControlValueAccessor,
} from '@angular/forms';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatSelectModule } from '@angular/material/select';
import {
  EMPTY_REQUIREMENT,
  OFFICIALS_COUNT_MAX,
  OFFICIAL_POSTS,
  levelsForPost,
} from '@pumas/shared-contracts';
import type {
  OfficialPost,
  OfficialsRequirement,
} from '@pumas/shared-contracts';
import { POST_LABELS, levelCode } from './officiels-affichage';

/**
 * Saisie du besoin en officiels (design écran 05 / 08) : deux lignes
 * symétriques « nombre × niveau minimum » (arbitres, scoreurs). Composant
 * de formulaire (`ControlValueAccessor`) partagé par le dialogue d'équipe
 * (défaut) et le dialogue de match. Invariant du contrat tenu ici : nombre 0
 * ⇒ niveau `null` et sélecteur désactivé ; nombre > 0 ⇒ premier niveau
 * proposé si aucun n'est choisi.
 */
@Component({
  selector: 'app-officiels-besoin-champs',
  imports: [ReactiveFormsModule, MatFormFieldModule, MatSelectModule],
  templateUrl: './officiels-besoin-champs.html',
  styleUrl: './officiels-besoin-champs.scss',
  providers: [
    {
      provide: NG_VALUE_ACCESSOR,
      useExisting: forwardRef(() => OfficielsBesoinChamps),
      multi: true,
    },
  ],
})
export class OfficielsBesoinChamps implements ControlValueAccessor {
  private readonly fb = inject(NonNullableFormBuilder);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly posts = OFFICIAL_POSTS;
  protected readonly postLabels = POST_LABELS;
  protected readonly counts = Array.from(
    { length: OFFICIALS_COUNT_MAX + 1 },
    (_, i) => i,
  );
  protected readonly levelCode = levelCode;
  protected readonly levelsFor = levelsForPost;

  protected readonly form = this.fb.group({
    arbitre: this.line(),
    scoreur: this.line(),
  });

  private onChange: (value: OfficialsRequirement) => void = () => undefined;
  private onTouched: () => void = () => undefined;

  constructor() {
    for (const post of OFFICIAL_POSTS) {
      const line = this.form.controls[post];
      line.controls.count.valueChanges
        .pipe(takeUntilDestroyed(this.destroyRef))
        .subscribe((count) => this.syncLevel(post, count));
    }
    this.form.valueChanges
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.onChange(this.value()));
  }

  private line() {
    return this.fb.group({
      count: this.fb.control(0),
      minLevel: this.fb.control<number | null>({ value: null, disabled: true }),
    });
  }

  /** 0 → niveau effacé et désactivé ; > 0 → activé, premier niveau par défaut. */
  private syncLevel(post: OfficialPost, count: number): void {
    const level = this.form.controls[post].controls.minLevel;
    if (count === 0) {
      level.setValue(null, { emitEvent: false });
      level.disable({ emitEvent: false });
    } else {
      if (level.value === null)
        level.setValue(levelsForPost(post)[0], { emitEvent: false });
      if (this.form.enabled) level.enable({ emitEvent: false });
    }
  }

  private value(): OfficialsRequirement {
    const raw = this.form.getRawValue();
    return {
      arbitre: {
        count: raw.arbitre.count,
        minLevel: raw.arbitre.count > 0 ? raw.arbitre.minLevel : null,
      },
      scoreur: {
        count: raw.scoreur.count,
        minLevel: raw.scoreur.count > 0 ? raw.scoreur.minLevel : null,
      },
    };
  }

  writeValue(value: OfficialsRequirement | null): void {
    const v = value ?? EMPTY_REQUIREMENT;
    this.form.setValue(
      {
        arbitre: { count: v.arbitre.count, minLevel: v.arbitre.minLevel },
        scoreur: { count: v.scoreur.count, minLevel: v.scoreur.minLevel },
      },
      { emitEvent: false },
    );
    for (const post of OFFICIAL_POSTS) this.syncLevel(post, v[post].count);
  }

  registerOnChange(fn: (value: OfficialsRequirement) => void): void {
    this.onChange = fn;
  }
  registerOnTouched(fn: () => void): void {
    this.onTouched = fn;
  }

  setDisabledState(disabled: boolean): void {
    if (disabled) this.form.disable({ emitEvent: false });
    else {
      this.form.enable({ emitEvent: false });
      for (const post of OFFICIAL_POSTS)
        this.syncLevel(post, this.form.controls[post].controls.count.value);
    }
  }

  protected touched(): void {
    this.onTouched();
  }
}
