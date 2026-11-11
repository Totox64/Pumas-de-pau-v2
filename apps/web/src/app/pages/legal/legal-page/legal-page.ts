import { Component, computed, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ContentBlocks } from '../../../shared/content/content-blocks';
import { LegalDocument } from '../legal-content';

@Component({
  selector: 'app-legal-page',
  imports: [RouterLink, ContentBlocks],
  templateUrl: './legal-page.html',
  styleUrl: './legal-page.scss',
})
export class LegalPage {
  readonly document = input.required<LegalDocument>();

  protected readonly sections = computed(() => this.document().sections);

  protected num(index: number): string {
    return String(index + 1).padStart(2, '0');
  }
}
