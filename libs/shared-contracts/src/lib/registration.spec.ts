import { isHelloAssoUrl } from './registration';

describe('isHelloAssoUrl', () => {
  it('accepte https sur les hôtes HelloAsso de production', () => {
    expect(
      isHelloAssoUrl(
        'https://www.helloasso.com/associations/pumas-de-pau/adhesions/x/widget',
      ),
    ).toBe(true);
    expect(isHelloAssoUrl('https://helloasso.com/x')).toBe(true);
  });

  it('refuse http, un hôte inconnu, un sous-domaine piégé et une URL illisible', () => {
    expect(isHelloAssoUrl('http://www.helloasso.com/x')).toBe(false);
    expect(isHelloAssoUrl('https://www.helloasso.com.evil.test/x')).toBe(false);
    expect(
      isHelloAssoUrl('https://evil.test/?u=https://www.helloasso.com'),
    ).toBe(false);
    expect(isHelloAssoUrl('https://www.helloasso.com@evil.test/')).toBe(false);
    expect(isHelloAssoUrl('https://www.helloasso.com:8443/x')).toBe(false);
    expect(isHelloAssoUrl('https://u:p@www.helloasso.com/x')).toBe(false);
    expect(isHelloAssoUrl('https://evil@www.helloasso.com/x')).toBe(false);
    expect(isHelloAssoUrl('javascript:alert(1)')).toBe(false);
    expect(isHelloAssoUrl('')).toBe(false);
  });

  it('accepte un hôte en majuscules', () => {
    expect(isHelloAssoUrl('https://WWW.HELLOASSO.COM/x')).toBe(true);
  });

  it('n’accepte l’hôte sandbox que sur demande', () => {
    const url = 'https://www.helloasso-sandbox.com/x';
    expect(isHelloAssoUrl(url)).toBe(false);
    expect(isHelloAssoUrl(url, { sandbox: true })).toBe(true);
  });
});
