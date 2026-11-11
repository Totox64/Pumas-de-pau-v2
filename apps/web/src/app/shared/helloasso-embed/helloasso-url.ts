import { isHelloAssoUrl } from '@pumas/shared-contracts';
import { environment } from '../../../environments/environment';

/**
 * HelloAsso URL this build may frame or link: production hosts always, the
 * sandbox host only under `ng serve` (`environment.helloAssoSandbox`, DT-054).
 */
export function isEmbeddableHelloAssoUrl(raw: unknown): raw is string {
  return isHelloAssoUrl(raw, { sandbox: environment.helloAssoSandbox });
}
