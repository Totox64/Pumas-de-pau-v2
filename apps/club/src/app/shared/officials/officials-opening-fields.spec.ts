import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { OfficialsOpeningFields } from './officials-opening-fields';

@Component({
  imports: [OfficialsOpeningFields, ReactiveFormsModule],
  template: `<app-officials-opening-fields
    [formControl]="control"
    [startsAt]="startsAt"
  />`,
})
class Host {
  control = new FormControl<number | null>(15);
  startsAt: string | null = '2027-02-20T14:00';
}

describe('OfficialsOpeningFields', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-28T09:00:00.000Z'));
    TestBed.configureTestingModule({ providers: [provideNoopAnimations()] });
  });
  afterEach(() => vi.useRealTimers());

  async function setup(value: number | null = 15, startsAt?: string | null) {
    const fixture = TestBed.createComponent(Host);
    fixture.componentInstance.control.setValue(value);
    if (startsAt !== undefined) fixture.componentInstance.startsAt = startsAt;
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    const q = <T extends HTMLElement>(id: string) =>
      el.querySelector<T>(`[data-testid="${id}"]`);
    const days = () => q<HTMLInputElement>('opening-days') as HTMLInputElement;
    const box = () =>
      el.querySelector<HTMLInputElement>(
        '[data-testid="opening-now"] input',
      ) as HTMLInputElement;
    const button = (label: string) =>
      el.querySelector<HTMLButtonElement>(
        `button[aria-label="${label}"]`,
      ) as HTMLButtonElement;
    return {
      fixture,
      el,
      control: fixture.componentInstance.control,
      days,
      box,
      button,
      hint: () => q('opening-hint')?.textContent?.trim() ?? null,
      error: () => q('opening-error')?.textContent?.trim() ?? null,
      async type(text: string) {
        days().value = text;
        days().dispatchEvent(new Event('input'));
        fixture.detectChanges();
        await fixture.whenStable();
        fixture.detectChanges();
      },
      click(target: HTMLElement) {
        target.click();
        fixture.detectChanges();
      },
    };
  }

  it('pré-rempli à 15 jours, avec la date et l’heure d’ouverture calculées', async () => {
    const s = await setup();
    expect(s.el.textContent).toContain('Ouvrir aux officiels');
    expect(s.el.textContent).toContain('jours avant le début');
    expect(s.days().value).toBe('15');
    expect(s.box().checked).toBe(false);
    expect(s.hint()).toBe('Ouverture le ven. 5 févr. à 14:00');
    expect(s.error()).toBeNull();
  });

  it('les boutons moins et plus changent le délai, bornés à 1', async () => {
    const s = await setup(2);
    s.click(s.button('Un jour de moins'));
    expect(s.control.value).toBe(1);
    expect(s.button('Un jour de moins').disabled).toBe(true);
    s.click(s.button('Un jour de plus'));
    expect(s.control.value).toBe(2);
  });

  it.each(['0', '366', '1.5', ''])(
    'saisie « %s » : valeur nulle, invalide, message des bornes',
    async (text) => {
      const s = await setup();
      await s.type(text);
      expect(s.control.value).toBeNull();
      expect(s.control.invalid).toBe(true);
      expect(s.error()).toBe('Entre 1 et 365 jours.');
      expect(s.hint()).toBeNull();
    },
  );

  it.each(['1', '365'])('la borne %s est acceptée', async (text) => {
    const s = await setup();
    await s.type(text);
    expect(s.control.value).toBe(Number(text));
    expect(s.control.valid).toBe(true);
  });

  it('« Ouvrir maintenant » : valeur 0, délai non modifiable, ouverture dès l’enregistrement', async () => {
    const s = await setup();
    s.click(s.box());
    await s.fixture.whenStable();
    expect(s.control.value).toBe(0);
    expect(s.control.valid).toBe(true);
    expect(s.days().disabled).toBe(true);
    expect(s.button('Un jour de plus').disabled).toBe(true);
    expect(s.hint()).toBe('Ouverture dès l’enregistrement');
    s.click(s.box());
    expect(s.control.value).toBe(15);
    expect(s.days().disabled).toBe(false);
  });

  it('« Ouvrir maintenant » coché efface une saisie invalide', async () => {
    const s = await setup();
    await s.type('400');
    s.click(s.box());
    expect(s.control.value).toBe(0);
    expect(s.control.valid).toBe(true);
    expect(s.error()).toBeNull();
  });

  it('une valeur 0 reçue coche la case, avec 15 jours en réserve', async () => {
    const s = await setup(0);
    expect(s.box().checked).toBe(true);
    expect(s.days().value).toBe('15');
    expect(s.days().disabled).toBe(true);
  });

  it('échéance déjà passée : ouverture dès l’enregistrement', async () => {
    const s = await setup(15, '2027-01-09T14:00');
    expect(s.hint()).toBe('Ouverture dès l’enregistrement');
  });

  it('début inconnu : aucune date annoncée', async () => {
    const s = await setup(15, null);
    expect(s.hint()).toBeNull();
  });
});
