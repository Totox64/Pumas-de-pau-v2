import { TestBed } from '@angular/core/testing';
import { BureauAdminSpace } from './bureau-admin-space';

describe('BureauAdminSpace (page protégée bureau-admin — US-001)', () => {
  it('affiche le contenu réservé à l’espace bureau-admin', () => {
    TestBed.configureTestingModule({ imports: [BureauAdminSpace] });
    const fixture = TestBed.createComponent(BureauAdminSpace);
    fixture.detectChanges();

    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.textContent).toContain('bureau-admin');
  });
});
