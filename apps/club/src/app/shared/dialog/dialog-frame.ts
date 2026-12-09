import {
  Component,
  Directive,
  ElementRef,
  ViewEncapsulation,
  afterRenderEffect,
  computed,
  contentChild,
  inject,
  input,
  output,
} from '@angular/core';
import { MatButton, MatIconButton } from '@angular/material/button';
import {
  MatDialogActions,
  MatDialogContent,
  MatDialogTitle,
} from '@angular/material/dialog';
import { MatDividerModule } from '@angular/material/divider';
import { MatIcon } from '@angular/material/icon';
import { MatMenu, MatMenuItem, MatMenuTrigger } from '@angular/material/menu';
import { MatTooltip } from '@angular/material/tooltip';
import type { DialogAction, DialogTone } from './dialog-action';

/**
 * Marks the bar note of a {@link DialogFrame} (« * champs obligatoires »,
 * lock summary): the frame renders its bar for a note alone, so it needs to
 * know the note is there, which a bare `ng-content` selector cannot tell.
 */
@Directive({ selector: '[appDialogNote]' })
export class DialogNote {}

/**
 * Marks the tab bar of a {@link DialogFrame}: projected between the header and
 * the scrolling content, so the tabs stay visible while the content scrolls.
 */
@Directive({ selector: '[appDialogTabs]' })
export class DialogTabs {}

/**
 * Marks an addon of a {@link DialogFrame} title (« Mineur » mark): projected
 * inside the `h2`, after the title text, so the dialog's accessible name
 * carries it too.
 */
@Directive({ selector: '[appDialogTitleAddon]' })
export class DialogTitleAddon {}

/**
 * Menu item blocked by a business reason: left enabled for MatMenu, whose
 * keyboard navigation skips disabled items, so its reason line is reached,
 * and announced as `aria-disabled="true"`. Written after render because
 * MatMenuItem's own `aria-disabled` host binding would win over a template
 * binding.
 */
@Directive({ selector: '[appMenuItemBlocked]' })
export class MenuItemBlocked {
  readonly appMenuItemBlocked = input(false);

  constructor() {
    const host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    const item = inject(MatMenuItem);
    afterRenderEffect(() => {
      const blocked = this.appMenuItemBlocked();
      host.setAttribute('aria-disabled', String(blocked || item.disabled));
    });
  }
}

/**
 * `encapsulation: None` (DT-022, DT-060): the frame styles content projected
 * from each dialog (rich kicker, note) and outweighs Material's dialog rules,
 * so its styles ship with this chunk under the unique `app-dialog` prefix.
 * Rules overriding Material carry its class as well, to outweigh its
 * single-class selectors whatever the style injection order.
 */
const DIALOG_FRAME_STYLES = `
  .app-dialog {
    display: flex;
    flex-direction: column;
    flex: 1 1 auto;
    min-height: 0;
  }

  .app-dialog__head {
    flex: none;
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: var(--space-4);
    padding: var(--space-6) var(--space-6) var(--space-4);
    border-bottom: 1px solid var(--grey-200);
  }

  .app-dialog [appDialogTabs] {
    flex: none;
    padding: var(--space-3) var(--space-6) 0;
  }

  /* The tab bar's own rule separates the header from the content. */
  .app-dialog__head:has(+ [appDialogTabs]) {
    border-bottom: 0;
  }

  .app-dialog__heading {
    min-width: 0;
  }

  .app-dialog__bar {
    width: 48px;
    height: 4px;
    margin: 0 0 var(--space-3);
    border-radius: 999px;
    background: var(--loss);
  }

  .app-dialog__kicker,
  .app-dialog [appDialogKicker] {
    margin: 0 0 var(--space-1);
    font-family: var(--font-label);
    font-size: 12px;
    font-weight: 700;
    letter-spacing: 0.14em;
    text-transform: uppercase;
    color: var(--pumas-gold-text);
  }

  .app-dialog--danger .app-dialog__kicker,
  .app-dialog--danger [appDialogKicker] {
    color: var(--loss);
  }

  /* Material's title padding and baseline strut are reset: the title lines
     up with the kicker and the meta. */
  .app-dialog__title.mat-mdc-dialog-title {
    margin: 0;
    padding: 0;
    white-space: normal;
    line-height: 1.3;
    color: var(--mat-sys-on-surface);
  }

  .app-dialog__title.mat-mdc-dialog-title::before {
    display: none;
  }

  /* A title addon sits after the text, wrapping below it when it lacks room. */
  .app-dialog__title.mat-mdc-dialog-title:has([appDialogTitleAddon]) {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-1) 10px;
  }

  .app-dialog__meta,
  .app-dialog [appDialogMeta] {
    margin: var(--space-1) 0 0;
    color: var(--grey-700);
    font: var(--mat-sys-body-small);
  }

  /* 24 px between the end of the content and the bar, scroll bottom included. */
  .app-dialog__content.mat-mdc-dialog-content {
    padding-bottom: var(--space-6);
  }

  .app-dialog__actions.mat-mdc-dialog-actions {
    flex: none;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-2) var(--space-3);
    padding: var(--space-4) var(--space-6) 20px;
    background: var(--grey-50);
    border-top: 1px solid var(--grey-200);
  }

  .app-dialog__actions.mat-mdc-dialog-actions .mat-mdc-button-base {
    margin: 0;
  }

  .app-dialog__note {
    font: var(--mat-sys-body-small);
    color: var(--grey-700);
  }

  .app-dialog__note:empty {
    display: none;
  }

  .app-dialog__menu-trigger.mat-mdc-icon-button {
    width: 44px;
    height: 44px;
    padding: 10px;
    border: 1.5px solid var(--grey-200);
    border-radius: var(--radius-card);
  }

  .app-dialog__menu-sep {
    margin: var(--space-1) 0;
  }

  /* Material sets the label colour on the item itself (a token), so the
     token is overridden rather than the text node. */
  .app-dialog__menu-item--danger.mat-mdc-menu-item {
    --mat-menu-item-label-text-color: var(--loss);
    --mat-menu-item-icon-color: var(--loss);
  }

  /* Blocked with a reason: only aria-disabled, so it stays readable (no
     Material dimming) and the greys do the muting. */
  .app-dialog__menu-item--blocked.mat-mdc-menu-item {
    cursor: default;
    --mat-menu-item-label-text-color: var(--grey-700);
    --mat-menu-item-icon-color: var(--grey-700);
  }

  .app-dialog__menu-label,
  .app-dialog__menu-reason {
    display: block;
  }

  .app-dialog__menu-reason {
    font-size: 12px;
    color: var(--grey-700);
  }

  .app-dialog__spacer {
    flex: 1 1 auto;
  }

  .app-dialog__action {
    min-height: 44px;
  }

  /* Compact, full screen (100dvh): the frame fills Material's flex-column
     surface and only the content scrolls, which pushes the bar to the bottom
     of the screen. Material caps the content at 65vh: lifted here, kept on
     desktop. A non-full-screen surface keeps its natural height. */
  @media (max-width: 959.98px) {
    .mat-mdc-dialog-component-host > .app-dialog > .app-dialog__content.mat-mdc-dialog-content {
      flex: 1 1 auto;
      max-height: none;
    }
  }

  /* Mobile: the note sits above the buttons, which share the width. */
  @media (max-width: 520px) {
    .app-dialog__actions.mat-mdc-dialog-actions {
      padding: 12px var(--space-4) var(--space-4);
    }

    .app-dialog__note {
      flex: 1 1 100%;
      order: -1;
    }

    .app-dialog__spacer {
      display: none;
    }

    .app-dialog__action {
      flex: 1 1 0;
    }
  }
`;

/**
 * Shared frame of every club dialog: header (kicker, title, meta, close
 * cross), scrolling content and actions bar (note, exit and primary buttons).
 * Used as the root of each dialog's template; the dialog keeps its own logic
 * and wires the cross through `closeRequested`.
 */
@Component({
  selector: 'app-dialog-frame',
  imports: [
    MatButton,
    MatIconButton,
    MatDialogActions,
    MatDialogContent,
    MatDialogTitle,
    MatDividerModule,
    MatIcon,
    MatMenu,
    MatMenuItem,
    MatMenuTrigger,
    MatTooltip,
    MenuItemBlocked,
  ],
  host: {
    class: 'app-dialog',
    '[class.app-dialog--danger]': "tone() === 'danger'",
  },
  template: `
    <header class="app-dialog__head">
      <div class="app-dialog__heading">
        @if (tone() === 'danger') {
          <div class="app-dialog__bar" aria-hidden="true"></div>
        }
        <ng-content select="[appDialogKicker]">
          @if (kicker()) {
            <p class="app-dialog__kicker">{{ kicker() }}</p>
          }
        </ng-content>
        <h2 mat-dialog-title class="app-dialog__title">
          {{ title() }} <ng-content select="[appDialogTitleAddon]" />
        </h2>
        <ng-content select="[appDialogMeta]">
          @if (meta()) {
            <p class="app-dialog__meta">{{ meta() }}</p>
          }
        </ng-content>
      </div>
      <button
        mat-icon-button
        type="button"
        aria-label="Fermer"
        data-testid="dialog-close"
        [disabled]="closeDisabled()"
        (click)="closeRequested.emit()"
      >
        <mat-icon>close</mat-icon>
      </button>
    </header>

    <ng-content select="[appDialogTabs]" />

    <mat-dialog-content class="app-dialog__content">
      <ng-content />
    </mat-dialog-content>

    @if (hasBar()) {
      <mat-dialog-actions class="app-dialog__actions">
        @if (menuItems().length > 0) {
          <button
            mat-icon-button
            type="button"
            class="app-dialog__menu-trigger"
            aria-label="Autres actions"
            data-testid="dialog-menu"
            [matMenuTriggerFor]="menu"
            (menuClosed)="runPendingMenuItem()"
          >
            <mat-icon>more_vert</mat-icon>
          </button>
          <mat-menu #menu="matMenu" yPosition="above">
            @for (item of menuItems(); track $index) {
              @if (item.separatorBefore) {
                <mat-divider class="app-dialog__menu-sep" />
              }
              <button
                mat-menu-item
                type="button"
                [class.app-dialog__menu-item--danger]="item.action.danger"
                [class.app-dialog__menu-item--blocked]="
                  !!item.action.disabledReason
                "
                [attr.data-testid]="item.action.testId ?? null"
                [appMenuItemBlocked]="!!item.action.disabledReason"
                [disableRipple]="!!item.action.disabledReason"
                [disabled]="
                  !!item.action.disabled && !item.action.disabledReason
                "
                (click)="pickMenuItem(item.action, $event)"
              >
                @if (item.action.icon) {
                  <mat-icon>{{ item.action.icon }}</mat-icon>
                }
                <span class="app-dialog__menu-label">{{
                  item.action.label
                }}</span>
                @if (item.action.disabledReason) {
                  <span class="app-dialog__menu-reason">{{
                    item.action.disabledReason
                  }}</span>
                }
              </button>
            }
          </mat-menu>
        }
        <div class="app-dialog__note">
          <ng-content select="[appDialogNote]" />
        </div>
        <span class="app-dialog__spacer"></span>
        @if (exitAction(); as a) {
          <button
            mat-stroked-button
            type="button"
            class="app-dialog__action"
            #tooltip="matTooltip"
            [attr.data-testid]="a.testId ?? null"
            [attr.aria-busy]="a.busy || null"
            [attr.cdkFocusInitial]="a.initialFocus ? '' : null"
            [disabled]="!!a.disabled || !!a.disabledReason"
            [disabledInteractive]="!!a.disabledReason"
            [matTooltip]="a.disabledReason ?? ''"
            matTooltipTouchGestures="off"
            (click)="activate(a, tooltip)"
          >
            @if (a.icon) {
              <mat-icon>{{ a.icon }}</mat-icon>
            }
            {{ a.label }}
            @if (a.disabledReason) {
              <mat-icon iconPositionEnd>info</mat-icon>
            }
          </button>
        }
        @if (primaryAction(); as a) {
          <button
            mat-flat-button
            type="button"
            class="app-dialog__action"
            #tooltip="matTooltip"
            [attr.data-testid]="a.testId ?? null"
            [attr.aria-busy]="a.busy || null"
            [attr.cdkFocusInitial]="a.initialFocus ? '' : null"
            [disabled]="!!a.disabled || !!a.disabledReason"
            [disabledInteractive]="!!a.disabledReason"
            [matTooltip]="a.disabledReason ?? ''"
            matTooltipTouchGestures="off"
            (click)="activate(a, tooltip)"
          >
            @if (a.icon) {
              <mat-icon>{{ a.icon }}</mat-icon>
            }
            {{ a.label }}
            @if (a.disabledReason) {
              <mat-icon iconPositionEnd>info</mat-icon>
            }
          </button>
        }
      </mat-dialog-actions>
    }
  `,
  styles: DIALOG_FRAME_STYLES,
  encapsulation: ViewEncapsulation.None,
})
export class DialogFrame {
  readonly title = input.required<string>();
  readonly kicker = input<string>();
  readonly meta = input<string>();
  readonly tone = input<DialogTone>('neutral');
  readonly closeDisabled = input(false);
  readonly exitAction = input<DialogAction>();
  readonly primaryAction = input<DialogAction>();
  readonly menuActions = input<readonly DialogAction[]>([]);

  /** Picked in the menu, run once the menu has closed. */
  private pendingMenuItem: DialogAction | null = null;

  readonly closeRequested = output<void>();

  /** Plain actions first, destructive ones last after a separator. */
  protected readonly menuItems = computed(() => {
    const all = this.menuActions();
    const plain = all.filter((a) => !a.danger);
    const danger = all.filter((a) => a.danger);
    return [...plain, ...danger].map((action, i) => ({
      action,
      separatorBefore: !!action.danger && i === plain.length && i > 0,
    }));
  });

  /** Only decides whether a note-only bar exists; the note is always projected. */
  protected readonly note = contentChild(DialogNote);
  protected readonly hasBar = computed(
    () =>
      !!this.exitAction() ||
      !!this.primaryAction() ||
      this.menuActions().length > 0 ||
      !!this.note(),
  );

  /**
   * A business reason opens the tooltip instead of running the action:
   * `disabledInteractive` keeps the button focusable and clickable so the
   * reason can be read, hence this guard.
   */
  protected activate(action: DialogAction, tooltip: MatTooltip): void {
    if (action.disabledReason) {
      tooltip.show();
      return;
    }
    if (action.disabled) return;
    action.run();
  }

  /**
   * An item with a business reason is only `aria-disabled`, so the menu's
   * keyboard navigation reaches it and its reason is read: a click on it
   * neither runs it nor closes the menu (as a natively disabled item).
   *
   * The picked action runs once the menu has closed and focused its trigger
   * again: a dialog opened by the action then gives the focus back to the
   * trigger, not to the menu item, which leaves the DOM with the menu.
   */
  protected pickMenuItem(action: DialogAction, event: Event): void {
    if (action.disabledReason) {
      event.stopPropagation();
      return;
    }
    if (action.disabled) return;
    this.pendingMenuItem = action;
  }

  protected runPendingMenuItem(): void {
    const action = this.pendingMenuItem;
    this.pendingMenuItem = null;
    action?.run();
  }
}
