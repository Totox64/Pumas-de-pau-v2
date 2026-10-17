import { Component, signal, viewChild } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { MatTooltip } from '@angular/material/tooltip';
import { By } from '@angular/platform-browser';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { vi } from 'vitest';
import type { HeldDiplomaDto } from '@pumas/shared-contracts';
import { DiplomaFields } from './diploma-fields';

@Component({
  imports: [DiplomaFields],
  template: `<app-diploma-fields [(held)]="held" today="2026-10-16" />`,
})
class Host {
  readonly held = signal<HeldDiplomaDto[]>([]);
  readonly fields = viewChild.required(DiplomaFields);
}

function setup(held: HeldDiplomaDto[] = []) {
  TestBed.configureTestingModule({
    imports: [Host],
    providers: [provideNoopAnimations()],
  });
  const fixture = TestBed.createComponent(Host);
  fixture.componentInstance.held.set(held);
  fixture.detectChanges();
  const el = fixture.nativeElement as HTMLElement;
  const checkbox = (code: string) =>
    el.querySelector(
      `mat-checkbox[data-code="${code}"] input`,
    ) as HTMLInputElement | null;
  const dateInput = (code: string) =>
    el.querySelector(`[data-testid="date-${code}"]`) as HTMLInputElement | null;
  const typeDate = (code: string, value: string) => {
    const input = dateInput(code) as HTMLInputElement;
    input.value = value;
    input.dispatchEvent(new Event('input'));
    input.dispatchEvent(new Event('blur'));
    fixture.detectChanges();
  };
  /** Native `<input type="date">` holding an incomplete / invalid entry: `value` reads ''. */
  const typeBadDate = (code: string, event: 'input' | 'blur') => {
    const input = dateInput(code) as HTMLInputElement;
    Object.defineProperty(input, 'validity', {
      configurable: true,
      value: { badInput: true },
    });
    input.value = '';
    input.dispatchEvent(new Event(event));
    fixture.detectChanges();
  };
  const click = (code: string) => {
    checkbox(code)?.click();
    fixture.detectChanges();
  };
  return {
    fixture,
    el,
    host: fixture.componentInstance,
    checkbox,
    dateInput,
    typeDate,
    typeBadDate,
    click,
  };
}

describe('DiplomaFields', () => {
  it('affiche les quatorze diplômes groupés en quatre filières, sigle seul et nom complet en infobulle', () => {
    const { el, fixture } = setup();
    expect(el.querySelectorAll('mat-checkbox')).toHaveLength(14);
    const groups = Array.from(el.querySelectorAll('[role="group"]'));
    expect(groups.map((g) => g.getAttribute('aria-label'))).toEqual([
      'Socle',
      'Arbitrage',
      'Scorage',
      'Encadrement',
    ]);
    expect(
      groups[1]
        .querySelector('mat-checkbox[data-code="AF1"] input')
        ?.getAttribute('aria-label'),
    ).toBe('AF1, Arbitre fédéral 1');
    const short = el.querySelector(
      '[data-testid="diploma-AF1"]',
    ) as HTMLButtonElement;
    expect(short.textContent?.trim()).toBe('AF1');
    expect(el.textContent).not.toContain('Arbitre fédéral 1');
    const tooltip = fixture.debugElement
      .query(By.css('[data-testid="diploma-AF1"]'))
      .injector.get(MatTooltip);
    expect(tooltip.message).toBe('Arbitre fédéral 1');
    expect(tooltip.touchGestures).toBe('off');
    const show = vi.spyOn(tooltip, 'show');
    short.click();
    expect(show).toHaveBeenCalled();
    // No date field for an unchecked diploma.
    expect(el.querySelector('input[type="date"]')).toBeNull();
  });

  it('cocher AF1 ajoute { code: AF1, obtainedAt: null } dans l’ordre du contrat et montre sa date', () => {
    const { host, click, dateInput } = setup([
      { code: 'SF1', obtainedAt: null },
    ]);
    click('AF1');
    expect(host.held()).toEqual([
      { code: 'AF1', obtainedAt: null },
      { code: 'SF1', obtainedAt: null },
    ]);
    const input = dateInput('AF1');
    expect(input?.type).toBe('date');
    expect(input?.max).toBe('2026-10-16');
    expect(input?.value).toBe('');
  });

  it('saisir une date met à jour obtainedAt ; l’effacer la remet à null', () => {
    const { host, typeDate, dateInput } = setup([
      { code: 'AF1', obtainedAt: null },
    ]);
    typeDate('AF1', '2023-03-14');
    expect(host.held()).toEqual([{ code: 'AF1', obtainedAt: '2023-03-14' }]);
    expect(host.fields().hasInvalidDate()).toBe(false);
    typeDate('AF1', '');
    expect(host.held()).toEqual([{ code: 'AF1', obtainedAt: null }]);
    expect(dateInput('AF1')?.value).toBe('');
  });

  it('pré-remplit la date connue d’un diplôme détenu', async () => {
    const { fixture, dateInput, checkbox } = setup([
      { code: 'AF1', obtainedAt: '2023-03-14' },
    ]);
    await fixture.whenStable();
    expect(checkbox('AF1')?.checked).toBe(true);
    expect(checkbox('SF1')?.checked).toBe(false);
    expect(dateInput('AF1')?.value).toBe('2023-03-14');
  });

  it('une date après aujourd’hui lève hasInvalidDate et affiche l’erreur', () => {
    const { host, el, typeDate } = setup([{ code: 'SF1', obtainedAt: null }]);
    typeDate('SF1', '2027-03-12');
    expect(host.fields().hasInvalidDate()).toBe(true);
    expect(el.querySelector('mat-error')?.textContent).toContain(
      'La date ne peut pas être dans le futur.',
    );
    typeDate('SF1', '2026-10-16');
    expect(host.fields().hasInvalidDate()).toBe(false);
    expect(el.querySelector('mat-error')).toBeNull();
  });

  it('une saisie incomplète ou invalide n’efface pas la date connue : erreur affichée et hasInvalidDate levé', () => {
    const { host, el, typeBadDate, typeDate, dateInput } = setup([
      { code: 'AF1', obtainedAt: '2023-03-14' },
    ]);
    typeBadDate('AF1', 'input');
    expect(host.held()).toEqual([{ code: 'AF1', obtainedAt: '2023-03-14' }]);
    expect(host.fields().hasInvalidDate()).toBe(true);
    expect(el.querySelector('mat-error')?.textContent).toContain(
      'Date incomplète ou invalide.',
    );
    Object.defineProperty(dateInput('AF1') as HTMLInputElement, 'validity', {
      configurable: true,
      value: { badInput: false },
    });
    typeDate('AF1', '2024-05-02');
    expect(host.held()).toEqual([{ code: 'AF1', obtainedAt: '2024-05-02' }]);
    expect(host.fields().hasInvalidDate()).toBe(false);
    expect(el.querySelector('mat-error')).toBeNull();
  });

  it('une saisie partielle dans un champ vide est détectée à la sortie du champ ; décocher la retire', () => {
    const { host, typeBadDate, click } = setup([
      { code: 'SF1', obtainedAt: null },
    ]);
    typeBadDate('SF1', 'blur');
    expect(host.fields().hasInvalidDate()).toBe(true);
    click('SF1');
    expect(host.fields().hasInvalidDate()).toBe(false);
  });

  it('une saisie vidée sans événement input (Chrome) est résolue à la sortie du champ : date effacée, plus d’erreur', () => {
    const { host, typeBadDate, dateInput, fixture, el } = setup([
      { code: 'AF1', obtainedAt: '2023-03-14' },
    ]);
    typeBadDate('AF1', 'input');
    expect(host.held()).toEqual([{ code: 'AF1', obtainedAt: '2023-03-14' }]);
    expect(host.fields().hasInvalidDate()).toBe(true);
    const input = dateInput('AF1') as HTMLInputElement;
    Object.defineProperty(input, 'validity', {
      configurable: true,
      value: { badInput: false },
    });
    input.value = '';
    input.dispatchEvent(new Event('blur'));
    fixture.detectChanges();
    expect(host.held()).toEqual([{ code: 'AF1', obtainedAt: null }]);
    expect(host.fields().hasInvalidDate()).toBe(false);
    expect(el.querySelector('mat-error')).toBeNull();
  });

  it('décocher retire le diplôme et efface sa date', () => {
    const { host, click, dateInput } = setup([
      { code: 'AF1', obtainedAt: '2023-03-14' },
      { code: 'SF1', obtainedAt: '2027-01-01' },
    ]);
    expect(host.fields().hasInvalidDate()).toBe(true);
    click('SF1');
    expect(host.held()).toEqual([{ code: 'AF1', obtainedAt: '2023-03-14' }]);
    expect(host.fields().hasInvalidDate()).toBe(false);
    expect(dateInput('SF1')).toBeNull();
    click('SF1');
    expect(host.held()).toEqual([
      { code: 'AF1', obtainedAt: '2023-03-14' },
      { code: 'SF1', obtainedAt: null },
    ]);
  });

  it('sans date fournie, « aujourd’hui » est la date du club (Europe/Paris), pas celle du navigateur ni UTC', () => {
    const maxFor = (now: string) => {
      vi.useFakeTimers({ now: new Date(now), toFake: ['Date'] });
      // Browser far ahead of Paris: its local calendar says the 17th.
      vi.spyOn(Date.prototype, 'getDate').mockReturnValue(17);
      try {
        TestBed.resetTestingModule();
        TestBed.configureTestingModule({
          imports: [DiplomaFields],
          providers: [provideNoopAnimations()],
        });
        const fixture = TestBed.createComponent(DiplomaFields);
        fixture.componentRef.setInput('held', [
          { code: 'AF1', obtainedAt: null },
        ]);
        fixture.detectChanges();
        return (
          (fixture.nativeElement as HTMLElement).querySelector(
            '[data-testid="date-AF1"]',
          ) as HTMLInputElement
        ).max;
      } finally {
        vi.restoreAllMocks();
        vi.useRealTimers();
      }
    };
    expect(maxFor('2026-10-16T12:00:00Z')).toBe('2026-10-16');
    // 00:30 in Paris (CEST): already the 17th while UTC says the 16th.
    expect(maxFor('2026-10-16T22:30:00Z')).toBe('2026-10-17');
    // 00:30 in Paris (CET, the night of the spring DST change).
    expect(maxFor('2026-03-28T23:30:00Z')).toBe('2026-03-29');
  });
});
