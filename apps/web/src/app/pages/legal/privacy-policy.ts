import { Component } from '@angular/core';
import { LegalPage } from './legal-page/legal-page';
import { PRIVACY_POLICY } from './privacy-policy.content';

@Component({
  selector: 'app-privacy-policy',
  imports: [LegalPage],
  template: `<app-legal-page [document]="document" />`,
})
export class PrivacyPolicy {
  protected readonly document = PRIVACY_POLICY;
}
