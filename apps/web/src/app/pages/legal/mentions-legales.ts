import { Component } from '@angular/core';
import { LegalPage } from './legal-page/legal-page';
import { MENTIONS_LEGALES } from './mentions-legales.content';

@Component({
  selector: 'app-mentions-legales',
  imports: [LegalPage],
  template: `<app-legal-page [document]="document" />`,
})
export class MentionsLegales {
  protected readonly document = MENTIONS_LEGALES;
}
