import { detecterPlateforme } from './plateforme';

const UA_ANDROID_CHROME =
  'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36';
const UA_IPHONE_SAFARI =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1';
const UA_IPAD_CLASSIQUE =
  'Mozilla/5.0 (iPad; CPU OS 16_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/16.6 Mobile/15E148 Safari/604.1';
const UA_MAC_SAFARI =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Safari/605.1.15';
const UA_WINDOWS_CHROME =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';

describe('detecterPlateforme (DT-037 — heuristique UX, jamais un droit)', () => {
  it('reconnaît Android (Chrome) via le User-Agent', () => {
    expect(detecterPlateforme(UA_ANDROID_CHROME, 'Linux armv8l', 5)).toBe(
      'android',
    );
  });

  it('reconnaît un iPhone via le User-Agent', () => {
    expect(detecterPlateforme(UA_IPHONE_SAFARI, 'iPhone', 5)).toBe('ios');
  });

  it('reconnaît un iPad classique via le User-Agent', () => {
    expect(detecterPlateforme(UA_IPAD_CLASSIQUE, 'iPad', 5)).toBe('ios');
  });

  it('reconnaît un iPad en mode « site de bureau » (MacIntel tactile)', () => {
    expect(detecterPlateforme(UA_MAC_SAFARI, 'MacIntel', 5)).toBe('ios');
  });

  it('ne confond pas un Mac de bureau (MacIntel sans tactile) avec un iPad', () => {
    expect(detecterPlateforme(UA_MAC_SAFARI, 'MacIntel', 0)).toBe('autre');
  });

  it('renvoie « autre » pour Windows', () => {
    expect(detecterPlateforme(UA_WINDOWS_CHROME, 'Win32', 0)).toBe('autre');
  });

  it('renvoie « autre » pour des valeurs vides', () => {
    expect(detecterPlateforme('', '', 0)).toBe('autre');
  });
});
