import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { AccessDenied } from './access-denied';

describe('AccessDenied (page — rôles indépendants)', () => {
  it('affiche un message indiquant que l’accès est refusé', () => {
    TestBed.configureTestingModule({
      imports: [AccessDenied],
      providers: [provideRouter([])],
    });
    const fixture = TestBed.createComponent(AccessDenied);
    fixture.detectChanges();

    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.textContent).toContain('Accès refusé');
    expect(compiled.textContent).toContain(
      "un rôle que vous n'avez pas",
    );
  });
});
