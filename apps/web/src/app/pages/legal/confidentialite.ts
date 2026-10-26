import { Component } from '@angular/core';
import { CONFIDENTIALITE } from './confidentialite.content';
import { LegalPage } from './legal-page/legal-page';

@Component({
  selector: 'app-confidentialite',
  imports: [LegalPage],
  template: `<app-legal-page [document]="document" />`,
})
export class Confidentialite {
  protected readonly document = CONFIDENTIALITE;
}
