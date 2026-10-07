import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { provideHttpClient } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { vi } from 'vitest';
import { CompteDeleteDialog } from './compte-delete-dialog';

describe('CompteDeleteDialog', () => {
  it('n’active Supprimer qu’après la saisie exacte de SUPPRIMER, puis ferme sur true', () => {
    const close = vi.fn();
    TestBed.configureTestingModule({
      imports: [CompteDeleteDialog],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideNoopAnimations(),
        {
          provide: MAT_DIALOG_DATA,
          useValue: {
            account: { id: 'a', firstName: 'Sophie', lastName: 'Bidegain' },
          },
        },
        { provide: MatDialogRef, useValue: { close } },
      ],
    });
    const fixture = TestBed.createComponent(CompteDeleteDialog);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    const btn = el.querySelector(
      '[data-testid="confirm"]',
    ) as HTMLButtonElement;
    expect(btn.disabled).toBe(true);
    fixture.componentInstance['confirmation'].set('supprimer');
    fixture.detectChanges();
    expect(btn.disabled).toBe(true);
    fixture.componentInstance['confirmation'].set('SUPPRIMER');
    fixture.detectChanges();
    expect(btn.disabled).toBe(false);
    fixture.componentInstance['confirm']();
    TestBed.inject(HttpTestingController)
      .expectOne('/api/users/a')
      .flush(null, { status: 204, statusText: 'No Content' });
    expect(close).toHaveBeenCalledWith(true);
  });
});
