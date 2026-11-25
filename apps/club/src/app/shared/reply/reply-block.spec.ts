import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ReplyBlock } from './reply-block';
import { ReplyChoice } from './reply-choice';

@Component({
  imports: [ReplyBlock],
  template: `<app-reply-block
    title="Mon officiat"
    [choices]="choices()"
    [note]="note()"
    [disabled]="disabled()"
    (choose)="chosen.push($event)"
    ><span appReplyBadge data-testid="badge">Présent</span></app-reply-block
  >`,
})
class Host {
  readonly choices = signal<readonly ReplyChoice[]>([
    { id: 'present', label: 'Présent', on: true },
    { id: 'absent', label: 'Absent', on: false },
  ]);
  readonly note = signal<string | null>('Modifiable jusqu’au verrouillage.');
  readonly disabled = signal(false);
  readonly chosen: string[] = [];
}

describe('ReplyBlock', () => {
  function render() {
    TestBed.configureTestingModule({ imports: [Host] });
    const fixture = TestBed.createComponent(Host);
    fixture.detectChanges();
    return { fixture, el: fixture.nativeElement as HTMLElement };
  }
  const btn = (el: HTMLElement, id: string) =>
    el.querySelector(`[data-testid="choice-${id}"]`) as HTMLButtonElement;

  it('affiche le titre et le badge projeté', () => {
    const { el } = render();
    expect(el.querySelector('h3')?.textContent?.trim()).toBe('Mon officiat');
    expect(el.querySelector('[data-testid="badge"]')).not.toBeNull();
  });

  it('le choix courant est plein avec une coche, les autres en contour', () => {
    const { el } = render();
    const on = btn(el, 'present');
    expect(on.hasAttribute('mat-flat-button')).toBe(true);
    expect(on.getAttribute('aria-pressed')).toBe('true');
    expect(on.querySelector('mat-icon')?.textContent?.trim()).toBe('check');
    const off = btn(el, 'absent');
    expect(off.hasAttribute('mat-stroked-button')).toBe(true);
    expect(off.getAttribute('aria-pressed')).toBe('false');
    expect(off.querySelector('mat-icon')).toBeNull();
  });

  it('un clic émet l’id du choix', () => {
    const { fixture, el } = render();
    btn(el, 'absent').click();
    expect(fixture.componentInstance.chosen).toEqual(['absent']);
  });

  it('désactivé : aucun bouton cliquable', () => {
    const { fixture, el } = render();
    fixture.componentInstance.disabled.set(true);
    fixture.detectChanges();
    const buttons = Array.from(el.querySelectorAll('button'));
    expect(buttons.length).toBe(2);
    expect(buttons.every((b) => b.disabled)).toBe(true);
  });

  it('sans choix : badge seul, ni boutons ni note', () => {
    const { fixture, el } = render();
    fixture.componentInstance.choices.set([]);
    fixture.componentInstance.note.set(null);
    fixture.detectChanges();
    expect(el.querySelector('button')).toBeNull();
    expect(el.querySelector('p')).toBeNull();
    expect(el.querySelector('[data-testid="badge"]')).not.toBeNull();
  });

  it('trois choix : classe d’empilement', () => {
    const { fixture, el } = render();
    expect(el.querySelector('.reply__choices--three')).toBeNull();
    fixture.componentInstance.choices.set([
      { id: 'a', label: 'A', on: false },
      { id: 'b', label: 'B', on: false },
      { id: 'c', label: 'C', on: false },
    ]);
    fixture.detectChanges();
    expect(el.querySelector('.reply__choices--three')).not.toBeNull();
  });
});
