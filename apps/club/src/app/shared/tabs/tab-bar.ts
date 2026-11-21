import { Component, ElementRef, inject, input, model } from '@angular/core';

export interface TabItem {
  readonly key: string;
  readonly label: string;
  /** A response is awaited in this tab. */
  readonly dot?: boolean;
}

/**
 * Underlined tab bar (gold, like the Events page tabs). Renders nothing for
 * fewer than two tabs; arrow keys move the selection.
 */
@Component({
  selector: 'app-tab-bar',
  template: `
    @if (tabs().length > 1) {
      <div class="tabs" role="tablist" [attr.aria-label]="label() ?? null">
        @for (tab of tabs(); track tab.key) {
          <button
            type="button"
            role="tab"
            class="tabs__tab"
            [class.tabs__tab--active]="tab.key === value()"
            [attr.aria-selected]="tab.key === value()"
            [attr.tabindex]="tab.key === value() ? 0 : -1"
            [attr.data-testid]="'tab-' + tab.key"
            (click)="value.set(tab.key)"
            (keydown)="onKey($event)"
          >
            {{ tab.label }}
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

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  protected onKey(event: KeyboardEvent): void {
    const step =
      event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
    if (step === 0) return;
    event.preventDefault();
    const tabs = this.tabs();
    const current = tabs.findIndex((t) => t.key === this.value());
    const next = tabs[(current + step + tabs.length) % tabs.length];
    this.value.set(next.key);
    queueMicrotask(() =>
      this.host.nativeElement
        .querySelector<HTMLElement>(`[data-testid="tab-${next.key}"]`)
        ?.focus(),
    );
  }
}
