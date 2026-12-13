import { DOCUMENT } from '@angular/common';
import { TestBed } from '@angular/core/testing';
import { detectIosGuideVariant, USER_AGENT } from './ios-guide-variant';

const IPHONE_PREFIX =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko)';
const IPHONE_27 = `${IPHONE_PREFIX} Version/27.0 Mobile/15E148 Safari/604.1`;
const IPHONE_26 = `${IPHONE_PREFIX} Version/26.1 Mobile/15E148 Safari/604.1`;
const IPHONE_17 =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1';
const IPHONE_CHROME = `${IPHONE_PREFIX} CriOS/131.0.6778.73 Mobile/15E148 Safari/604.1`;
const IPAD_DESKTOP_26 =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Safari/605.1.15';
const ANDROID_WEBVIEW =
  'Mozilla/5.0 (Linux; Android 14; Pixel 8 Build/AP1A; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/126.0.0.0 Mobile Safari/537.36';

describe('detectIosGuideVariant (DT-037 — heuristique UX, jamais un droit)', () => {
  it('Safari 27 sur iPhone → « 27 »', () => {
    expect(detectIosGuideVariant('ios', IPHONE_27)).toBe('27');
  });

  it('Safari 26 sur iPhone → « 26 »', () => {
    expect(detectIosGuideVariant('ios', IPHONE_26)).toBe('26');
  });

  it('Safari 17 sur iPhone → « 18 et avant »', () => {
    expect(detectIosGuideVariant('ios', IPHONE_17)).toBe('18');
  });

  it('Chrome sur iPhone (sans Version/) → « 27 »', () => {
    expect(detectIosGuideVariant('ios', IPHONE_CHROME)).toBe('27');
  });

  it('User-Agent vide → « 27 »', () => {
    expect(detectIosGuideVariant('ios', '')).toBe('27');
  });

  it('Version/ illisible → « 27 »', () => {
    expect(
      detectIosGuideVariant('ios', `${IPHONE_PREFIX} Version/abc Safari/604.1`),
    ).toBe('27');
  });

  it('version future (Safari 30) → « 27 »', () => {
    expect(
      detectIosGuideVariant(
        'ios',
        `${IPHONE_PREFIX} Version/30.0 Mobile/15E148 Safari/604.1`,
      ),
    ).toBe('27');
  });

  it('version à trois composants (26.0.1) → « 26 »', () => {
    expect(
      detectIosGuideVariant(
        'ios',
        `${IPHONE_PREFIX} Version/26.0.1 Mobile/15E148 Safari/604.1`,
      ),
    ).toBe('26');
  });

  it('iPad en mode bureau sous Safari 26 → « 26 »', () => {
    expect(detectIosGuideVariant('ios', IPAD_DESKTOP_26)).toBe('26');
  });

  it('Android (Version/4.0 de la WebView) → « 27 »', () => {
    expect(detectIosGuideVariant('android', ANDROID_WEBVIEW)).toBe('27');
  });

  it('Safari sur Mac (plateforme « autre ») → « 27 »', () => {
    expect(detectIosGuideVariant('autre', IPAD_DESKTOP_26)).toBe('27');
  });
});

describe('USER_AGENT', () => {
  it('lit le User-Agent du navigateur', () => {
    const userAgent = TestBed.inject(USER_AGENT);
    expect(userAgent).toBe(
      TestBed.inject(DOCUMENT).defaultView?.navigator.userAgent,
    );
  });
});
