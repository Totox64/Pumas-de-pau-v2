import { TestBed } from '@angular/core/testing';
import { MatDialog, MatDialogRef } from '@angular/material/dialog';
import type { PublicEventDto } from '@pumas/shared-contracts';
import { firstValueFrom } from 'rxjs';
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

  function lines(): (string | undefined)[] {
    return Array.from(content().querySelectorAll('.line')).map((line) =>
      line.textContent?.trim(),
    );
  }

  it('affiche titre, puis exactement type, date et horaire, équipe, sans ligne lieu', async () => {
    await settle(open({ ...EVENT, title: 'Tournoi de Bizanos' }));
    expect(content().querySelector('h2')?.textContent).toBe(
      'Tournoi de Bizanos',
    );
    expect(lines()).toEqual([
      'Entraînement',
      'Jeudi 5 novembre 2026 · 18:00 – 20:00',
      '12U',
    ]);
    expect(content().querySelector('mat-icon')).toBeNull();
  });

  it('affiche l’équipe même si le titre la contient', async () => {
    await settle(open(EVENT));
    expect(content().querySelector('h2')?.textContent).toBe('Entraînement 12U');
    expect(lines()).toContain('12U');
  });

  it('affiche le lieu avec son icône quand il existe', async () => {
    await settle(open({ ...EVENT, location: 'Stade de Bizanos' }));
    expect(content().textContent).toContain('Stade de Bizanos');
    expect(content().querySelector('mat-icon')?.textContent).toBe('place');
  });

  it('rend le focus à l’élément déclencheur à la fermeture', async () => {
    const trigger = document.createElement('button');
    document.body.appendChild(trigger);
    trigger.focus();
    const ref = open(EVENT);
    await settle(ref);
    await firstValueFrom(ref.afterOpened());
    await settle(ref);
    expect(document.activeElement).not.toBe(trigger);
    ref.close();
    await firstValueFrom(ref.afterClosed());
    await settle(ref);
    expect(document.activeElement).toBe(trigger);
    trigger.remove();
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
