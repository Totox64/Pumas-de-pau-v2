import { Directive, TemplateRef, inject } from '@angular/core';

/**
 * Read-only badge of a closed reply line, provided by the container:
 * `<ng-template appReplyBadge let-key>`, where `key` is the line's key.
 */
@Directive({ selector: 'ng-template[appReplyBadge]' })
export class ReplyBadge {
  readonly template = inject<TemplateRef<{ $implicit: string }>>(TemplateRef);
}
