import { DOCUMENT } from '@angular/common';
import { TestBed } from '@angular/core/testing';
import { detectIosGuideVariant, USER_AGENT } from './ios-guide-variant';
import {
  IPHONE_PREFIX,
  UA_ANDROID_WEBVIEW,
  UA_CHROME_IOS,
  UA_FIREFOX_IOS,
  UA_SAFARI_17,
  UA_SAFARI_26,
  UA_SAFARI_26_DESKTOP,
  UA_SAFARI_27,
} from './testing';

describe('detectIosGuideVariant (DT-037 — heuristique UX, jamais un droit)', () => {
  it('Safari 27 sur iPhone → « 27 »', () => {
    expect(detectIosGuideVariant('ios', UA_SAFARI_27)).toBe('27');
  });

  it('Safari 26 sur iPhone → « 26 »', () => {
    expect(detectIosGuideVariant('ios', UA_SAFARI_26)).toBe('26');
  });

  it('Safari 17 sur iPhone → « 18 et avant »', () => {
    expect(detectIosGuideVariant('ios', UA_SAFARI_17)).toBe('18');
  });

  it.each([
    ['Chrome', UA_CHROME_IOS],
    ['Firefox', UA_FIREFOX_IOS],
  ])('%s sur iPhone (sans Version/) → « 27 »', (_browser, userAgent) => {
    expect(detectIosGuideVariant('ios', userAgent)).toBe('27');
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
    expect(detectIosGuideVariant('ios', UA_SAFARI_26_DESKTOP)).toBe('26');
  });

  it('Android (Version/4.0 de la WebView) → « 27 »', () => {
    expect(detectIosGuideVariant('android', UA_ANDROID_WEBVIEW)).toBe('27');
  });

  it('Safari sur Mac (plateforme « autre ») → « 27 »', () => {
    expect(detectIosGuideVariant('autre', UA_SAFARI_26_DESKTOP)).toBe('27');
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
