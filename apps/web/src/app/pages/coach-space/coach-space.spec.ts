import { TestBed } from '@angular/core/testing';
import { CoachSpace } from './coach-space';

describe('CoachSpace (page protégée coach-staff — US-001)', () => {
  it('affiche le contenu réservé à l’espace coach', () => {
    TestBed.configureTestingModule({ imports: [CoachSpace] });
    const fixture = TestBed.createComponent(CoachSpace);
    fixture.detectChanges();

    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.textContent).toContain('coach');
  });
});
