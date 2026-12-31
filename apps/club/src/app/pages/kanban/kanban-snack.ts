import type { SnackService } from '../../shared/snack-bar/snack.service';

/** The Kanban's plain messages; one with an action uses the service itself. */
export function kanbanSnack(
  snack: SnackService,
  kind: 'success' | 'error',
  message: string,
): void {
  snack.show({ kind, message, closable: true, duration: 5000 });
}
