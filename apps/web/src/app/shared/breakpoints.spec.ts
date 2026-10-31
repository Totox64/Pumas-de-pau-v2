import { BreakpointObserver } from '@angular/cdk/layout';
import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { COMPACT_MEDIA_QUERY, injectIsCompact } from './breakpoints';

function isCompactWhen(matches: boolean): boolean {
  const observe = vi.fn(() => of({ matches, breakpoints: {} }));
  TestBed.configureTestingModule({
    providers: [
      {
        provide: BreakpointObserver,
        useValue: { observe, isMatched: () => matches },
      },
    ],
  });
  const result = TestBed.runInInjectionContext(() => injectIsCompact()());
  expect(observe).toHaveBeenCalledWith(COMPACT_MEDIA_QUERY);
  return result;
}

describe('injectIsCompact', () => {
  it('vaut true quand la requête compacte correspond', () => {
    expect(isCompactWhen(true)).toBe(true);
  });

  it('vaut false sinon', () => {
    expect(isCompactWhen(false)).toBe(false);
  });
});
