import { TestBed } from '@angular/core/testing';
import { ProfileParents } from './profile-parents';

describe('ProfileParents', () => {
  it('une ligne « Parent » par parent', () => {
    const fixture = TestBed.createComponent(ProfileParents);
    fixture.componentRef.setInput('parents', [
      { firstName: 'Julien', lastName: 'Etcheverry' },
      { firstName: 'Marie', lastName: 'Etcheverry' },
    ]);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;

    expect(
      Array.from(el.querySelectorAll('dt')).map((dt) => dt.textContent),
    ).toEqual(['Parent', 'Parent']);
    expect(
      Array.from(el.querySelectorAll('dd')).map((dd) => dd.textContent),
    ).toEqual(['Julien Etcheverry', 'Marie Etcheverry']);
  });
});
