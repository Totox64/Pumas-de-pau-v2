import type { ResponsesChoice } from '@pumas/shared-contracts';
import type { Observable } from 'rxjs';
import type {
  ConfirmDialogChoice,
  ConfirmDialogData,
} from '../../shared/dialog/confirm-dialog';

function option(
  key: ResponsesChoice,
  label: string,
  sub: string,
  save: (responses: ResponsesChoice) => Observable<unknown>,
): ConfirmDialogChoice {
  return {
    key,
    label,
    sub,
    paragraphs: [],
    confirmLabel: 'Enregistrer',
    action: () => save(key),
  };
}

/** Choice cards « Garder les réponses » (preselected) / « Remettre à zéro »; `save` runs inside the dialog. */
export function attendanceResetChoice(
  meta: string,
  save: (responses: ResponsesChoice) => Observable<unknown>,
): ConfirmDialogData {
  return {
    kicker: 'Modifier l’évènement',
    title: 'Réponses déjà données',
    meta,
    confirmLabel: 'Enregistrer',
    choice: {
      label: 'Réponses',
      initial: 'keep',
      options: [
        option(
          'keep',
          'Garder les réponses',
          'Les invités sont prévenus du changement.',
          save,
        ),
        option(
          'reset',
          'Remettre à zéro',
          'Tous les invités repassent sans réponse et sont prévenus.',
          save,
        ),
      ],
    },
  };
}
