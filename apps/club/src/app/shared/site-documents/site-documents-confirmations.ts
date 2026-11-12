import {
  documentErrorKind,
  documentExtensionOf,
  type PublicDocumentDto,
} from '@pumas/shared-contracts';
import type { Observable } from 'rxjs';
import { apiErrorCode } from '../../core/http/api-error';
import type { ConfirmDialogData } from '../dialog/confirm-dialog';
import { documentFailureMessage, fileMeta } from './site-documents-messages';

/**
 * Replacement of a document's file (shared dialog, DT-047): the card shows
 * the new file; the display name stays, the extension follows the new file.
 */
export function replaceDocumentConfirmation(
  document: PublicDocumentDto,
  file: File,
  action: () => Observable<unknown>,
): ConfirmDialogData {
  const extension = documentExtensionOf(file.name) ?? undefined;
  return {
    kicker: 'Remplacement',
    title: `Remplacer « ${document.label} » par ce fichier ?`,
    detail: { heading: file.name, lines: [fileMeta(file)] },
    paragraphs: [
      'Le nom affiché est conservé. Le fichier actuel est supprimé.',
    ],
    confirmLabel: 'Remplacer',
    action,
    failureMessage: (err) => documentFailureMessage(err, { extension }),
  };
}

/**
 * Deletion of a document (shared dialog, DT-047). A document already gone
 * meets the intent: the dialog closes as confirmed.
 */
export function deleteDocumentConfirmation(
  document: PublicDocumentDto,
  action: () => Observable<unknown>,
): ConfirmDialogData {
  return {
    tone: 'danger',
    kicker: 'Suppression',
    title: `Supprimer « ${document.label} » ?`,
    paragraphs: ['Le fichier ne sera plus proposé sur le site.'],
    confirmLabel: 'Supprimer',
    action,
    failureMessage: (err) =>
      documentErrorKind(apiErrorCode(err)) === 'DOCUMENT_NOT_FOUND'
        ? null
        : documentFailureMessage(err),
  };
}
