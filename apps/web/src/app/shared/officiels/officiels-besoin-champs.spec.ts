import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import {
  EMPTY_REQUIREMENT,
  type OfficialsRequirement,
} from '@pumas/shared-contracts';
import { OfficielsBesoinChamps } from './officiels-besoin-champs';

@Component({
  imports: [ReactiveFormsModule, OfficielsBesoinChamps],
  template: `<app-officiels-besoin-champs [formControl]="ctrl" />`,
})
class Host {
  ctrl = new FormControl<OfficialsRequirement>(EMPTY_REQUIREMENT, {
    nonNullable: true,
  });
  disabled = signal(false);
}

function setup(value: OfficialsRequirement = EMPTY_REQUIREMENT) {
  TestBed.configureTestingModule({
    imports: [Host],
    providers: [provideNoopAnimations()],
  });
  const fixture = TestBed.createComponent(Host);
  fixture.componentInstance.ctrl.setValue(value);
  fixture.detectChanges();
  const inner = fixture.debugElement.children[0]
    .componentInstance as OfficielsBesoinChamps;
  return {
    fixture,
    host: fixture.componentInstance,
    inner,
    el: fixture.nativeElement as HTMLElement,
  };
}

describe('OfficielsBesoinChamps', () => {
  it('affiche deux lignes (Arbitres, Scoreurs) et désactive le niveau quand le nombre est 0', () => {
    const { el, inner } = setup();
    expect(el.textContent).toContain('Arbitres');
    expect(el.textContent).toContain('Scoreurs');
    expect(inner['form'].controls.arbitre.controls.minLevel.disabled).toBe(
      true,
    );
  });

  it('nombre > 0 active le niveau et propose le premier niveau par défaut ; retour à 0 efface le niveau', () => {
    const { host, inner, fixture } = setup();
    inner['form'].controls.arbitre.controls.count.setValue(2);
    fixture.detectChanges();
    expect(inner['form'].controls.arbitre.controls.minLevel.enabled).toBe(true);
    expect(host.ctrl.value).toEqual({
      arbitre: { count: 2, minLevel: 1 },
      scoreur: { count: 0, minLevel: null },
    });
    inner['form'].controls.arbitre.controls.minLevel.setValue(2);
    expect(host.ctrl.value.arbitre).toEqual({ count: 2, minLevel: 2 });
    inner['form'].controls.arbitre.controls.count.setValue(0);
    expect(host.ctrl.value).toEqual(EMPTY_REQUIREMENT);
  });

  it('writeValue reflète une valeur externe ; setDisabledState fige tout', () => {
    const { inner, host, fixture } = setup({
      arbitre: { count: 2, minLevel: 1 },
      scoreur: { count: 1, minLevel: 2 },
    });
    expect(inner['form'].getRawValue()).toEqual({
      arbitre: { count: 2, minLevel: 1 },
      scoreur: { count: 1, minLevel: 2 },
    });
    host.ctrl.disable();
    fixture.detectChanges();
    expect(inner['form'].disabled).toBe(true);
  });
});
