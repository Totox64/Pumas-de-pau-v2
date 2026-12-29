import { provideRouter } from '@angular/router';
import { TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';
import { StatsService } from '../../../core/stats/stats.service';
import { StatsEmpty } from './stats-empty';

function render(destinations: unknown) {
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      { provide: StatsService, useValue: { destinations: () => destinations } },
    ],
  });
  const fixture = TestBed.createComponent(StatsEmpty);
  fixture.detectChanges();
  return fixture.nativeElement as HTMLElement;
}

describe('StatsEmpty', () => {
  it('affiche la carte « Aucune statistique »', () => {
    const el = render(of([]));
    expect(el.textContent).toContain('Aucune statistique');
    expect(el.textContent).not.toContain('indisponibles');
    expect(el.querySelector('h1')?.textContent).toContain('Stats');
  });

  it('affiche « Statistiques indisponibles » quand la requête des destinations a échoué', () => {
    const el = render(throwError(() => new Error('500')));
    expect(el.textContent).toContain('Statistiques indisponibles');
    expect(el.textContent).toContain('cloud_off');
    expect(el.textContent).not.toContain('Aucune statistique');
  });

  it('fournit une feuille de style que jsdom analyse', () => {
    render(of([]));
    const style = Array.from(document.querySelectorAll('style')).find(
      (element) => element.textContent?.includes('.stats-empty'),
    );
    expect(style).toBeDefined();
    expect(style?.sheet).not.toBeNull();
  });
});
