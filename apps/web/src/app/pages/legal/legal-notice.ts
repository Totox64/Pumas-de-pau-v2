import { Component } from '@angular/core';
import { LEGAL_NOTICE } from './legal-notice.content';
import { LegalPage } from './legal-page/legal-page';

@Component({
  selector: 'app-legal-notice',
  imports: [LegalPage],
  template: `<app-legal-page [document]="document" />`,
})
export class LegalNotice {
  protected readonly document = LEGAL_NOTICE;
}
