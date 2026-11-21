import { HELLOASSO_SANDBOX } from '@pumas/helloasso-embed';
import { environment } from '../environments/environment';
import { appConfig } from './app.config';

describe('appConfig', () => {
  it('règle la sandbox HelloAsso sur environment.helloAssoSandbox (DT-063)', () => {
    expect(appConfig.providers).toContainEqual({
      provide: HELLOASSO_SANDBOX,
      useValue: environment.helloAssoSandbox,
    });
  });
});
