import { inject } from '@angular/core';
import { isHelloAssoUrl } from '@pumas/shared-contracts';
import { HELLOASSO_SANDBOX } from './sandbox';

/**
 * Check of a HelloAsso URL this build may frame or link: production hosts
 * always, the sandbox host only when `HELLOASSO_SANDBOX` allows it (DT-055).
 * Call in an injection context.
 */
export function injectHelloAssoUrlCheck(): (raw: unknown) => raw is string {
  const sandbox = inject(HELLOASSO_SANDBOX);
  return (raw: unknown): raw is string => isHelloAssoUrl(raw, { sandbox });
}
