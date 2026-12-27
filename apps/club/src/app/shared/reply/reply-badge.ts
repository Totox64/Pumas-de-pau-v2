import { Directive, TemplateRef, inject } from '@angular/core';

/** Context of the badge template: the line's key as `$implicit`. */
export interface ReplyBadgeContext {
  readonly $implicit: string;
}

/**
 * Read-only badge of a reply line, provided by the container:
 * `<ng-template appReplyBadge let-key>`, where `key` is the line's key.
 */
@Directive({ selector: 'ng-template[appReplyBadge]' })
export class ReplyBadge {
  readonly template = inject<TemplateRef<ReplyBadgeContext>>(TemplateRef);

  static ngTemplateContextGuard(
    _dir: ReplyBadge,
    ctx: unknown,
  ): ctx is ReplyBadgeContext {
    return true;
  }
}
