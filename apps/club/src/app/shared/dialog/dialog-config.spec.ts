import { DESKTOP_DIALOG_CONFIG, frameDialogConfig } from './dialog-config';

describe('frameDialogConfig', () => {
  it('prend tout l’écran en compact', () => {
    expect(frameDialogConfig(true, '520px')).toEqual({
      width: '100vw',
      maxWidth: '100vw',
      height: '100dvh',
    });
  });

  it('épingle la largeur donnée près du haut sur bureau', () => {
    expect(frameDialogConfig(false, '520px')).toEqual({
      width: '520px',
      maxWidth: '100vw',
      ...DESKTOP_DIALOG_CONFIG,
    });
  });
});
