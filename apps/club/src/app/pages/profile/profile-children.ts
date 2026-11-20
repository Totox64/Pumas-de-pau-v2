import { BreakpointObserver, Breakpoints } from '@angular/cdk/layout';
import { NgTemplateOutlet } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  output,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatDialog } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { MatTooltipModule } from '@angular/material/tooltip';
import {
  MAX_CHILDREN,
  type ChildDto,
  type PersonNameDto,
} from '@pumas/shared-contracts';
import { map } from 'rxjs';
import { formatIsoDate } from '../../shared/officials/officials-display';
import { SnackService } from '../../shared/snack-bar/snack.service';
import { openChildAddDialog } from './child-add-dialog';
import { openChildDialog } from './child-dialog';

/** Row of the list, texts resolved. */
interface ChildRow {
  readonly child: ChildDto;
  readonly meta: string;
  readonly club: string;
}

/**
 * "Mes enfants" card of an adult's profile (design screens 01 and 10): one
 * row per effective child, the way in to the add dialog, and « Gérer » per
 * row. Emits `saved` with a child created or saved, as the server rendered
 * it, and `changed` once the list otherwise changed on the server, so the
 * page reloads it.
 */
@Component({
  selector: 'app-profile-children',
  imports: [
    NgTemplateOutlet,
    MatButtonModule,
    MatCardModule,
    MatIconModule,
    MatTooltipModule,
  ],
  templateUrl: './profile-children.html',
  styleUrl: './profile-children.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProfileChildren {
  private readonly dialog = inject(MatDialog);
  private readonly snack = inject(SnackService);

  readonly children = input.required<readonly ChildDto[]>();
  /** The signed-in adult, named in the child dialog. */
  readonly parent = input.required<PersonNameDto>();
  readonly saved = output<ChildDto>();
  readonly changed = output<void>();

  /** Below 960 px (shell compact format). */
  protected readonly compact = toSignal(
    inject(BreakpointObserver)
      .observe([Breakpoints.XSmall, Breakpoints.Small])
      .pipe(map((r) => r.matches)),
    { initialValue: false },
  );

  protected readonly full = computed(
    () => this.children().length >= MAX_CHILDREN,
  );

  protected readonly rows = computed<readonly ChildRow[]>(() =>
    this.children().map((child) => {
      const club = [
        child.category?.name,
        child.teams.map((team) => team.name).join(', '),
      ]
        .filter((part) => !!part)
        .join(' · ');
      const meta = this.compact()
        ? [`${child.age} ans`, child.category?.name]
            .filter((part) => !!part)
            .join(' · ')
        : `Naissance ${formatIsoDate(child.birthDate)} · ${child.age} ans`;
      return { child, meta, club };
    }),
  );

  protected manage(child: ChildDto): void {
    openChildDialog(this.dialog, this.compact(), {
      child,
      parent: this.parent(),
    }).subscribe((result) => {
      if (typeof result === 'object') this.saved.emit(result);
      else if (result) this.changed.emit();
    });
  }

  protected add(): void {
    if (this.full()) return;
    openChildAddDialog(this.dialog, this.compact()).subscribe((child) => {
      if (!child) return;
      this.snack.show({
        kind: 'success',
        message: `Compte de ${child.firstName} créé.`,
        duration: 4000,
      });
      this.saved.emit(child);
    });
  }
}
