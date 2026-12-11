import { provideRouter } from '@angular/router';
import { TestBed } from '@angular/core/testing';
import { StatsEmpty } from './stats-empty';

describe('StatsEmpty', () => {
  it('affiche la carte « Aucune statistique »', () => {
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    const fixture = TestBed.createComponent(StatsEmpty);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.textContent).toContain('Aucune statistique');
    expect(el.querySelector('h1')?.textContent).toContain('Stats');
  });
});
