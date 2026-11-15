/** Tone of a dialog: `danger` adds the red rule and a red kicker. */
export type DialogTone = 'neutral' | 'danger';

/**
 * An action of a {@link DialogFrame}: the exit or primary button of the bar,
 * or a line of the "Autres actions" menu. Described as data so the frame
 * renders every dialog's actions the same way.
 */
export interface DialogAction {
  readonly label: string;
  readonly run: () => void;
  /** Rendered as `data-testid`; keep each dialog's existing ids. */
  readonly testId?: string;
  /** Leading `<mat-icon>` name (e.g. 'content_copy'). */
  readonly icon?: string;
  /** Greyed out without explanation (saving, invalid form, busy). */
  readonly disabled?: boolean;
  /** Business reason: greyed out, explained (tooltip in the bar, line in the menu). */
  readonly disabledReason?: string | null;
  /** Sets `aria-busy` (operation in progress). */
  readonly busy?: boolean;
  /** Destructive: red, last in the menu after a separator. */
  readonly danger?: boolean;
  /** Receives `cdkFocusInitial`. */
  readonly initialFocus?: boolean;
}
