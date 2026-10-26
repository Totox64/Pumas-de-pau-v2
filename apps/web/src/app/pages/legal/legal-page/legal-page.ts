import { Component, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { LegalDocument, PLACEHOLDER_PREFIX } from '../legal-content';

@Component({
  selector: 'app-legal-page',
  imports: [RouterLink],
  templateUrl: './legal-page.html',
  styleUrl: './legal-page.scss',
})
export class LegalPage {
  readonly document = input.required<LegalDocument>();

  protected readonly placeholderPrefix = PLACEHOLDER_PREFIX;

  protected num(index: number): string {
    return String(index + 1).padStart(2, '0');
  }
}
