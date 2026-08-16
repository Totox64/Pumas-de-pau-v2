import { TestBed } from '@angular/core/testing';
import { Home } from './home';

describe('Home (page placeholder)', () => {
  it('affiche un texte de bienvenue', () => {
    TestBed.configureTestingModule({ imports: [Home] });
    const fixture = TestBed.createComponent(Home);
    fixture.detectChanges();

    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.textContent).toContain('Bienvenue');
  });
});
