import { TestBed } from '@angular/core/testing';
import { AccessDenied } from './access-denied';

describe('AccessDenied (page — US-001)', () => {
  it('affiche un message indiquant que l’accès est refusé', () => {
    TestBed.configureTestingModule({ imports: [AccessDenied] });
    const fixture = TestBed.createComponent(AccessDenied);
    fixture.detectChanges();

    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.textContent).toContain('refusé');
  });
});
