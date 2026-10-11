/**
 * Desktop dialogs are pinned near the top instead of centred: a centred
 * dialog jumps every time its content grows or shrinks (officials panel,
 * type switch, diplomas shown or hidden). Compact dialogs open full screen.
 */
export const DESKTOP_DIALOG_POSITION = { top: '6vh' } as const;
