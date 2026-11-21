import { InjectionToken } from '@angular/core';

/**
 * Whether this build may frame or link the HelloAsso sandbox host (DT-055,
 * DT-063). Each app provides its `environment.helloAssoSandbox`: `true` under
 * `ng serve` only. Defaults to `false`, the deployed behaviour.
 */
export const HELLOASSO_SANDBOX = new InjectionToken<boolean>(
  'HELLOASSO_SANDBOX',
  { providedIn: 'root', factory: () => false },
);
