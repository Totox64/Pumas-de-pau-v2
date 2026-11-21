import { environment as devEnvironment } from './environment';
import { environment } from './environment.prod';

describe('environment.prod', () => {
  it('déclare `production: true`', () => {
    expect(environment.production).toBe(true);
  });

  it('refuse la sandbox HelloAsso ; seul ng serve l’accepte (DT-055)', () => {
    expect(environment.helloAssoSandbox).toBe(false);
    expect(devEnvironment.helloAssoSandbox).toBe(true);
  });
});
