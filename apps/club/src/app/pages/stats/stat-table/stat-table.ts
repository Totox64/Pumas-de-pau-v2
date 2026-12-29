import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  output,
  signal,
} from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { MatTooltip } from '@angular/material/tooltip';
import { RouterLink } from '@angular/router';
import type { StatFamily, StatFamilyTables } from '@pumas/shared-contracts';
import { familyTabs } from '../../../core/stats/stats-format';
import { LongPressTooltip } from '../../../shared/long-press-tooltip/long-press-tooltip';
import { TabBar } from '../../../shared/tabs/tab-bar';

export interface StatLeadCell {
  readonly text: string;
  readonly link?: {
    readonly commands: readonly unknown[];
    readonly queryParams?: Record<string, string>;
  };
  readonly mark?: string;
}

export interface StatTableRow {
  readonly key: string;
  readonly lead: readonly StatLeadCell[];
  readonly values: readonly string[];
  readonly highlight?: boolean;
  readonly sheet?: { readonly url: string; readonly label: string } | null;
  /** Set on a row that toggles a detail: whether the detail is shown. */
  readonly expanded?: boolean;
}

/**
 * One table per stat family (tabs Frappe / Lancer / Défense): sticky first
 * lead column, columns labelled by the site's abbreviation with its English
 * label as tooltip, highlighted rows, totals row, optional match-sheet link,
 * rows toggling a detail (their first cell is the keyboard button).
 */
@Component({
  selector: 'app-stat-table',
  imports: [TabBar, MatIconModule, MatTooltip, LongPressTooltip, RouterLink],
  templateUrl: './stat-table.html',
  styleUrl: './stat-table.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class StatTable {
  readonly tables = input.required<StatFamilyTables<unknown>>();
  readonly leadHeaders = input.required<readonly string[]>();
  readonly rows =
    input.required<(family: StatFamily) => readonly StatTableRow[]>();
  readonly idPrefix = input.required<string>();
  readonly sheetHeader = input<string>();
  /** A toggling row (one with `expanded`), clicked anywhere. */
  readonly rowToggle = output<StatTableRow>();

  private readonly chosen = signal<string | null>(null);

  protected readonly tabs = computed(() => familyTabs(this.tables()));
  protected readonly family = computed(() => {
    const tabs = this.tabs();
    const chosen = this.chosen();
    return (tabs.find((t) => t.key === chosen) ?? tabs[0])?.key as
      StatFamily | undefined;
  });
  protected readonly familyLabel = computed(
    () => this.tabs().find((t) => t.key === this.family())?.label ?? null,
  );
  protected readonly table = computed(() => {
    const family = this.family();
    return family ? (this.tables()[family] ?? null) : null;
  });
  protected readonly body = computed(() => {
    const family = this.family();
    return family ? this.rows()(family) : [];
  });
  protected readonly hasSheets = computed(() =>
    this.body().some((row) => row.sheet),
  );

  protected select(key: string): void {
    this.chosen.set(key);
  }

  protected toggle(row: StatTableRow): void {
    if (row.expanded !== undefined) this.rowToggle.emit(row);
  }
}
