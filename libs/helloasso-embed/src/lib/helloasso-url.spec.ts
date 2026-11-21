import { TestBed } from '@angular/core/testing';
import { injectHelloAssoUrlCheck } from './helloasso-url';
import { HELLOASSO_SANDBOX } from './sandbox';

const PRODUCTION =
  'https://www.helloasso.com/associations/pumas-de-pau/boutiques/automne';
const SANDBOX =
  'https://www.helloasso-sandbox.com/associations/pumas/boutiques/automne';

function check(sandbox?: boolean): (raw: unknown) => boolean {
  TestBed.configureTestingModule({
    providers:
      sandbox === undefined
        ? []
        : [{ provide: HELLOASSO_SANDBOX, useValue: sandbox }],
  });
  return TestBed.runInInjectionContext(injectHelloAssoUrlCheck);
}

describe('injectHelloAssoUrlCheck', () => {
  it('par défaut (build déployé) : la production seule, la sandbox refusée', () => {
    const isEmbeddable = check();
    expect(isEmbeddable(PRODUCTION)).toBe(true);
    expect(isEmbeddable(SANDBOX)).toBe(false);
  });

  it('sandbox acceptée (ng serve) : la production et la sandbox', () => {
    const isEmbeddable = check(true);
    expect(isEmbeddable(PRODUCTION)).toBe(true);
    expect(isEmbeddable(SANDBOX)).toBe(true);
  });

  it.each(['http://www.helloasso.com/x', 'https://evil.example/x', 42])(
    'refuse %s',
    (url) => {
      expect(check(true)(url)).toBe(false);
    },
  );
});
