import {
  Component,
  ElementRef,
  input,
  model,
  viewChildren,
} from '@angular/core';

export interface TabItem {
  readonly key: string;
  readonly label: string;
  /** A response is awaited in this tab. */
  readonly dot?: boolean;
  /** Number of items of this tab, shown after its label. */
  readonly count?: number;
}

/**
 * Underlined tab bar (gold, like the Events page tabs). Renders nothing for
 * fewer than two tabs; arrow keys move the selection and the focus. With
 * `idPrefix`, each tab is `<prefix>-tab-<key>` and controls the panel
 * `<prefix>-panel-<key>`, which the host renders with `role="tabpanel"`.
 */
@Component({
  selector: 'app-tab-bar',
  template: `
    @if (tabs().length > 1) {
      <div
        class="tabs"
        [class.tabs--start]="!stretch()"
        role="tablist"
        [attr.aria-label]="label() ?? null"
      >
        @for (tab of tabs(); track tab.key) {
          <button
            #tabButton
            type="button"
            role="tab"
            class="tabs__tab"
            [class.tabs__tab--active]="tab.key === value()"
            [attr.aria-selected]="tab.key === value()"
            [attr.tabindex]="tab.key === value() ? 0 : -1"
            [attr.id]="idPrefix() ? idPrefix() + '-tab-' + tab.key : null"
            [attr.aria-controls]="
              idPrefix() ? idPrefix() + '-panel-' + tab.key : null
            "
            [attr.data-testid]="'tab-' + tab.key"
            (click)="value.set(tab.key)"
            (keydown)="onKey($event)"
          >
            {{ tab.label }}
            @if (tab.count !== undefined) {
              <small class="tabs__count">{{ tab.count }}</small>
            }
            @if (tab.dot) {
              <span
                class="tabs__dot"
                role="img"
                aria-label="Réponse attendue"
              ></span>
            }
          </button>
        }
      </div>
    }
  `,
  styleUrl: './tab-bar.scss',
})
export class TabBar {
  readonly tabs = input.required<readonly TabItem[]>();
  readonly label = input<string>();
  readonly value = model.required<string>();
  readonly idPrefix = input<string>();
  /** On a phone the tabs share the width; `false` keeps them left-aligned. */
  readonly stretch = input(true);

  private readonly buttons =
    viewChildren<ElementRef<HTMLButtonElement>>('tabButton');

  protected onKey(event: KeyboardEvent): void {
    const step =
      event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
    if (step === 0) return;
    event.preventDefault();
    const tabs = this.tabs();
    const current = tabs.findIndex((t) => t.key === this.value());
    const index = (current + step + tabs.length) % tabs.length;
    this.value.set(tabs[index].key);
    queueMicrotask(() => this.buttons()[index]?.nativeElement.focus());
  }
}
