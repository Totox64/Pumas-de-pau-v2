import { TestBed } from '@angular/core/testing';
import { MatDialog, MatDialogRef } from '@angular/material/dialog';
import type { PublicEventDto } from '@pumas/shared-contracts';
import { firstValueFrom } from 'rxjs';
import {
  EventDetailDialog,
  eventDetailDialogConfig,
} from './event-detail-dialog';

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
  function open(event: PublicEventDto, compact = false) {
    const ref = TestBed.inject(MatDialog).open(
      EventDetailDialog,
      eventDetailDialogConfig(event, compact),
    );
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
    return Array.from(content().querySelectorAll('.event-detail__line')).map(
      (line) => line.querySelector('.event-detail__line-text')?.textContent,
    );
  }

  function icons(): (string | null)[] {
    return Array.from(content().querySelectorAll('mat-icon')).map(
      (icon) => icon.textContent,
    );
  }

  it('affiche le type avec son point, le titre, puis exactement la date et l’horaire et l’équipe, sans ligne lieu', async () => {
    await settle(open({ ...EVENT, title: 'Tournoi de Bizanos' }));
    expect(content().querySelector('h2')?.textContent).toBe(
      'Tournoi de Bizanos',
    );
    expect(content().querySelector('.event-detail__type')?.textContent).toBe(
      'Entraînement',
    );
    expect(content().querySelector('.dot')?.getAttribute('data-type')).toBe(
      'entrainement',
    );
    expect(lines()).toEqual(['jeudi 5 novembre 2026 · 18:00 – 20:00', '12U']);
    expect(icons()).toEqual(['close', 'event', 'group']);
  });

  it('affiche l’équipe même si le titre la contient', async () => {
    await settle(open(EVENT));
    expect(content().querySelector('h2')?.textContent).toBe('Entraînement 12U');
    expect(lines()).toContain('12U');
  });

  it('affiche le lieu avec son icône quand il existe', async () => {
    await settle(open({ ...EVENT, location: 'Stade de Bizanos' }));
    expect(lines()).toContain('Stade de Bizanos');
    expect(icons()).toContain('place');
  });

  it('la croix est un bouton à icône Material', async () => {
    await settle(open(EVENT));
    expect(
      content().querySelector('.event-detail__close')?.classList,
    ).toContain('mat-mdc-icon-button');
  });

  it('le titre nomme le dialogue', async () => {
    await settle(open(EVENT));
    const panel = document.querySelector('mat-dialog-container');
    const title = content().querySelector('h2');
    expect(title?.id).toBeTruthy();
    expect(panel?.getAttribute('aria-labelledby')).toBe(title?.id);
  });

  it('la classe de la feuille englobe le contenu en compact', async () => {
    await settle(open(EVENT, true));
    expect(content().closest('.event-detail-panel--sheet')).not.toBeNull();
  });

  it('la classe de la feuille est absente du dialogue centré', async () => {
    await settle(open(EVENT));
    expect(content().closest('.event-detail-panel--sheet')).toBeNull();
  });

  it('rend le focus à l’élément déclencheur à la fermeture', async () => {
    const trigger = document.createElement('button');
    document.body.appendChild(trigger);
    try {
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
    } finally {
      trigger.remove();
    }
  });

  it.each([
    ['la croix', '.event-detail__close'],
    ['le bouton « Fermer » de la feuille', '.event-detail__sheet-close'],
  ])('%s ferme le panneau', async (_label, selector) => {
    const ref = open(EVENT);
    await settle(ref);
    const closed = vi.fn();
    ref.beforeClosed().subscribe(closed);
    content().querySelector<HTMLElement>(selector)?.click();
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

describe('eventDetailDialogConfig', () => {
  const data = EVENT;

  it('centré sur 480 px en largeur normale, sans dépasser l’écran', () => {
    const config = eventDetailDialogConfig(EVENT, false);
    expect(config).toMatchObject({
      data,
      width: '480px',
      maxWidth: 'calc(100vw - 32px)',
      panelClass: 'event-detail-panel',
      backdropClass: 'event-detail-backdrop',
    });
    expect(config.position).toBeUndefined();
  });

  it('feuille basse sur toute la largeur en compact', () => {
    expect(eventDetailDialogConfig(EVENT, true)).toMatchObject({
      data,
      width: '100%',
      maxWidth: '100%',
      position: { bottom: '0' },
      panelClass: ['event-detail-panel', 'event-detail-panel--sheet'],
    });
  });
});
