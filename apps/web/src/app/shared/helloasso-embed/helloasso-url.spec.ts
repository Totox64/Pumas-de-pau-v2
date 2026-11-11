import { environment } from '../../../environments/environment';
import { environment as deployedEnvironment } from '../../../environments/environment.prod';
import { isEmbeddableHelloAssoUrl } from './helloasso-url';

const PRODUCTION =
  'https://www.helloasso.com/associations/pumas-de-pau/boutiques/automne';
const SANDBOX =
  'https://www.helloasso-sandbox.com/associations/pumas/boutiques/automne';

describe('isEmbeddableHelloAssoUrl', () => {
  const devFlag = environment.helloAssoSandbox;

  afterEach(() => {
    environment.helloAssoSandbox = devFlag;
  });

  it('ng serve admet la production et la sandbox', () => {
    expect(isEmbeddableHelloAssoUrl(PRODUCTION)).toBe(true);
    expect(isEmbeddableHelloAssoUrl(SANDBOX)).toBe(true);
  });

  it('le build déployé refuse la sandbox', () => {
    environment.helloAssoSandbox = deployedEnvironment.helloAssoSandbox;
    expect(environment.helloAssoSandbox).toBe(false);
    expect(isEmbeddableHelloAssoUrl(PRODUCTION)).toBe(true);
    expect(isEmbeddableHelloAssoUrl(SANDBOX)).toBe(false);
  });

  it.each(['http://www.helloasso.com/x', 'https://evil.example/x', 42])(
    'refuse %s',
    (url) => {
      expect(isEmbeddableHelloAssoUrl(url)).toBe(false);
    },
  );
});
