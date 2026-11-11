import { frameHeight, isPageChange } from './widget-message';

describe('messages du widget HelloAsso', () => {
  it('frameHeight ignore les hauteurs inutilisables et plafonne les valeurs démesurées', () => {
    expect(frameHeight({ height: 912.4 })).toBe(913);
    expect(frameHeight('{"height":900}')).toBe(900);
    expect(frameHeight({ height: 1e9 })).toBe(20_000);
    for (const bad of [
      { height: 0 },
      { height: -5 },
      { height: NaN },
      { height: Infinity },
      { height: 'abc' },
      { event: 'purchase' },
      null,
      'abc',
      42,
      {},
    ]) {
      expect(frameHeight(bad)).toBeNull();
    }
  });

  it('isPageChange reconnaît le message de changement de page du widget', () => {
    expect(isPageChange({ scrollToTop: true })).toBe(true);
    expect(isPageChange('{"scrollToTop":true}')).toBe(true);
    for (const other of [
      { scrollToTop: false },
      { scrollToTop: 'true' },
      { height: 900 },
      null,
      'abc',
      42,
    ]) {
      expect(isPageChange(other)).toBe(false);
    }
  });
});
