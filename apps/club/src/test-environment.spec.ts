import { FocusTrap, FocusTrapFactory } from '@angular/cdk/a11y';
import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';

// Guards the zone pin set in vite.config.mts (pool + env.TZ): without it,
// tests would silently run in the machine zone.
describe('test environment', () => {
  it('les tests web tournent hors du fuseau de Paris (garde-fou DT-034)', () => {
    expect(Intl.DateTimeFormat().resolvedOptions().timeZone).toBe(
      'Pacific/Kiritimati',
    );
    expect(new Date('2026-06-01T00:00:00Z').getTimezoneOffset()).toBe(-840);
  });
});

// Guards the fake geometry of test-setup.ts: permissive enough for the CDK to
// focus a displayed element, not so much that it hides a real defect.
describe('test environment — focus initial du CDK', () => {
  let host: HTMLElement;
  let trap: FocusTrap | undefined;

  beforeEach(() => {
    host = document.createElement('div');
    document.body.append(host);
  });

  function focusInitial(markup: string) {
    host.innerHTML = markup;
    trap = TestBed.inject(FocusTrapFactory).create(host);
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    trap.focusInitialElement();
    return { warn, button: host.querySelector('button') };
  }

  afterEach(() => {
    trap?.destroy();
    trap = undefined;
    host.remove();
    vi.restoreAllMocks();
  });

  it('un bouton marqué et affiché reçoit le focus sans avertissement', () => {
    const { warn, button } = focusInitial(
      '<button cdkFocusInitial>Annuler</button>',
    );

    expect(warn).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(button);
  });

  it.each([
    ['désactivé', '<button cdkFocusInitial disabled>Annuler</button>'],
    [
      'sous visibility: hidden',
      '<div style="visibility: hidden"><button cdkFocusInitial>Annuler</button></div>',
    ],
    [
      'sous display: none',
      '<div style="display: none"><button cdkFocusInitial>Annuler</button></div>',
    ],
  ])('un bouton marqué %s reste signalé et sans focus', (_case, markup) => {
    const { warn, button } = focusInitial(markup);

    expect(warn).toHaveBeenCalledWith(
      "Element matching '[cdkFocusInitial]' is not focusable.",
      button,
    );
    expect(document.activeElement).not.toBe(button);
  });
});
