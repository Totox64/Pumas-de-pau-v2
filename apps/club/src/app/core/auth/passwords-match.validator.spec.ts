import { FormControl, FormGroup } from '@angular/forms';
import { passwordsMatch } from './passwords-match.validator';

const group = (newPassword: string, confirmation: string) =>
  new FormGroup({
    newPassword: new FormControl(newPassword),
    confirmation: new FormControl(confirmation),
  });

describe('passwordsMatch', () => {
  it('ne signale rien quand la confirmation est identique', () => {
    expect(passwordsMatch(group('abcdefgh', 'abcdefgh'))).toBeNull();
  });

  it('signale une discordance quand la confirmation diffère', () => {
    expect(passwordsMatch(group('abcdefgh', 'abcdefgx'))).toEqual({
      mismatch: true,
    });
  });
});
