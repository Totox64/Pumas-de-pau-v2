import { Component } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { PUBLIC_DOCUMENTS_MAX } from '@pumas/shared-contracts';
import { Page } from '../../shared/page/page';
import {
  SiteDocuments,
  type SiteDocumentsCopy,
} from '../../shared/site-documents/site-documents';
import { BUREAU_ADMIN_BREADCRUMB } from '../bureau-admin-hub/bureau-admin-breadcrumb';

const LIMIT_MESSAGE = `${PUBLIC_DOCUMENTS_MAX} documents au plus : supprimez-en un pour en ajouter.`;

/**
 * « Documents d'inscription » page of the bureau (DF-017, DT-056): the files
 * offered for download on the site's Inscription page, managed through the
 * shared document list; the add button lives in the page header.
 */
@Component({
  selector: 'app-site-registration',
  imports: [MatButtonModule, MatIconModule, Page, SiteDocuments],
  templateUrl: './site-registration.html',
  styleUrl: './site-registration.scss',
})
export class SiteRegistration {
  protected readonly breadcrumb = BUREAU_ADMIN_BREADCRUMB;
  protected readonly max = PUBLIC_DOCUMENTS_MAX;
  protected readonly limitMessage = LIMIT_MESSAGE;
  protected readonly copy: SiteDocumentsCopy = {
    dialogKicker: "Documents d'inscription",
    labelHint: 'Le visiteur lit ce nom sur la page Inscription.',
    emptyTitle: 'Aucun document',
    emptyText:
      "La page Inscription du site n'affiche pas la section des documents.",
    limitMessage: LIMIT_MESSAGE,
    counter: (count) =>
      `${count} ${count > 1 ? 'documents' : 'document'} sur ${PUBLIC_DOCUMENTS_MAX} · classés par nom, comme sur le site`,
  };
}
