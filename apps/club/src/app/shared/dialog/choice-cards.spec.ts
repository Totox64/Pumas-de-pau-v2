import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ChoiceCards, type ChoiceCard } from './choice-cards';

const OPTIONS: readonly ChoiceCard[] = [
  { key: 'one', label: 'Cette séance', sub: 'Tout reste modifiable.' },
  { key: 'following', label: 'Et les suivantes', sub: '49 séances' },
];

@Component({
  imports: [ChoiceCards],
  template: `<app-choice-cards
    label="Appliquer à"
    [options]="options()"
    [disabled]="disabled()"
    [focusFirst]="focusFirst()"
    [(value)]="value"
  />`,
})
class Host {
  readonly options = signal<readonly ChoiceCard[]>(OPTIONS);
  readonly value = signal('one');
  readonly disabled = signal(false);
  readonly focusFirst = signal(false);
}

function setup() {
  const fixture = TestBed.createComponent(Host);
  fixture.detectChanges();
  const el = fixture.nativeElement as HTMLElement;
  const radios = () =>
    Array.from(el.querySelectorAll<HTMLInputElement>('input[type="radio"]'));
  return { fixture, el, radios };
}

describe('ChoiceCards', () => {
  it('shows one native radio per option, sharing a name, in a labelled group', () => {
    const { el, radios } = setup();
    expect(radios()).toHaveLength(2);
    expect(radios()[0].name).toBeTruthy();
    expect(radios()[0].name).toBe(radios()[1].name);
    const group = el.querySelector('[role="radiogroup"]');
    expect(group?.getAttribute('aria-label')).toBe('Appliquer à');
    expect(el.textContent).toContain('Tout reste modifiable.');
    expect(el.textContent).toContain('49 séances');
  });

  it('checks and marks the current value', () => {
    const { el, radios } = setup();
    expect(radios().map((r) => r.checked)).toEqual([true, false]);
    const cards = el.querySelectorAll('.choice-card');
    expect(cards[0].classList).toContain('choice-card--on');
    expect(cards[1].classList).not.toContain('choice-card--on');
  });

  it('updates the value when another card is picked', () => {
    const { fixture, el, radios } = setup();
    radios()[1].click();
    fixture.detectChanges();
    expect(fixture.componentInstance.value()).toBe('following');
    expect(el.querySelectorAll('.choice-card')[1].classList).toContain(
      'choice-card--on',
    );
  });

  it('two groups on a page do not share a radio name', () => {
    const first = setup().radios()[0].name;
    const second = setup().radios()[0].name;
    expect(first).not.toBe(second);
  });

  it('option sans ligne d’explication : le libellé seul', () => {
    const { fixture, el } = setup();
    fixture.componentInstance.options.set([
      { key: 'one', label: 'Nos partenaires' },
      { key: 'two', label: 'Les mentions spéciales' },
    ]);
    fixture.detectChanges();
    expect(el.textContent).toContain('Nos partenaires');
    expect(el.querySelectorAll('.choice-card__sub')).toHaveLength(0);
  });

  it('can be disabled while an action runs', () => {
    const { fixture, radios } = setup();
    fixture.componentInstance.disabled.set(true);
    fixture.detectChanges();
    expect(radios().every((r) => r.disabled)).toBe(true);
  });

  it('marks the first radio cdkFocusInitial on request only', () => {
    const { fixture, el, radios } = setup();
    expect(el.querySelector('[cdkFocusInitial]')).toBeNull();
    fixture.componentInstance.focusFirst.set(true);
    fixture.detectChanges();
    expect(radios()[0].hasAttribute('cdkFocusInitial')).toBe(true);
    expect(el.querySelectorAll('[cdkFocusInitial]')).toHaveLength(1);
  });
});
