import type { MatDialogConfig } from '@angular/material/dialog';

/**
 * Desktop dialogs are pinned near the top instead of centred: a centred
 * dialog jumps every time its content grows or shrinks (officials panel,
 * type switch, diplomas shown or hidden). The height is capped at 88vh,
 * leaving the same 6vh margin at the bottom: the CDK pane only caps itself at
 * 100% of the viewport, so a tall dialog would otherwise lose its actions
 * below the fold. Material's surface is a flex column whose content scrolls,
 * so the content shrinks instead. Compact dialogs open full screen and do not
 * use this config.
 */
export const DESKTOP_DIALOG_CONFIG = {
  position: { top: '6vh' },
  maxHeight: '88vh',
} as const satisfies Pick<MatDialogConfig, 'position' | 'maxHeight'>;

/**
 * Open config of a {@link DialogFrame} dialog: full screen in compact,
 * otherwise `width` pinned near the top ({@link DESKTOP_DIALOG_CONFIG}).
 */
export function frameDialogConfig(
  compact: boolean,
  width: string,
): Pick<
  MatDialogConfig,
  'width' | 'maxWidth' | 'height' | 'position' | 'maxHeight'
> {
  return compact
    ? { width: '100vw', maxWidth: '100vw', height: '100dvh' }
    : { width, maxWidth: '100vw', ...DESKTOP_DIALOG_CONFIG };
}
