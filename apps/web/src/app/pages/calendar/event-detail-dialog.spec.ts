import { TestBed } from '@angular/core/testing';
import { MatDialog, MatDialogRef } from '@angular/material/dialog';
import type { PublicEventDto } from '@pumas/shared-contracts';
import { EventDetailDialog } from './event-detail-dialog';

const EVENT: PublicEventDto = {
  id: 'e1',
  type: 'entrainement',
  title: 'Entraînement 12U',
  teamName: '12U',
  startsAt: '2026-11-05T18:00',
  endsAt: '2026-11-05T20:00',
  location: null,
};

describe('EventDetailDialog', () => {
  function open(event: PublicEventDto) {
    const ref = TestBed.inject(MatDialog).open(EventDetailDialog, {
      data: event,
    });
    ref.afterClosed().subscribe();
    return ref;
  }

  function content(): HTMLElement {
    return document.querySelector('app-event-detail-dialog') as HTMLElement;
  }

  async function settle(ref: MatDialogRef<EventDetailDialog>) {
    TestBed.tick();
    await new Promise((resolve) => setTimeout(resolve, 0));
    TestBed.tick();
    return ref;
  }

  afterEach(() => {
    TestBed.inject(MatDialog).closeAll();
  });

  it('affiche titre, type, date et horaire, équipe, sans ligne lieu', async () => {
    await settle(open(EVENT));
    expect(content().querySelector('h2')?.textContent).toBe('Entraînement 12U');
    const text = content().textContent ?? '';
    expect(text).toContain('Entraînement');
    expect(text).toContain('Jeudi 5 novembre 2026 · 18:00 – 20:00');
    expect(text).toContain('12U');
    expect(content().querySelector('mat-icon')).toBeNull();
  });

  it('affiche le lieu avec son icône quand il existe', async () => {
    await settle(open({ ...EVENT, location: 'Stade de Bizanos' }));
    expect(content().textContent).toContain('Stade de Bizanos');
    expect(content().querySelector('mat-icon')?.textContent).toBe('place');
  });

  it('ne montre aucun autre champ que ceux du contrat public', async () => {
    await settle(open(EVENT));
    expect(content().textContent?.toLowerCase()).not.toContain('notes');
  });

  it('le bouton « Fermer » ferme le panneau', async () => {
    const ref = open(EVENT);
    await settle(ref);
    const closed = vi.fn();
    ref.beforeClosed().subscribe(closed);
    const button = Array.from(content().querySelectorAll('button')).find(
      (b) => b.textContent?.trim() === 'Fermer',
    );
    button?.click();
    await settle(ref);
    expect(closed).toHaveBeenCalled();
  });

  it('la touche Échap ferme le panneau', async () => {
    const ref = open(EVENT);
    await settle(ref);
    const closed = vi.fn();
    ref.beforeClosed().subscribe(closed);
    content().dispatchEvent(
      new KeyboardEvent('keydown', {
        key: 'Escape',
        code: 'Escape',
        keyCode: 27,
        bubbles: true,
      }),
    );
    await settle(ref);
    expect(closed).toHaveBeenCalled();
  });
});
