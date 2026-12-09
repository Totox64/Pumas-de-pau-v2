import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { OverlayContainer } from '@angular/cdk/overlay';
import { MatDialog, MatDialogRef } from '@angular/material/dialog';
import { By } from '@angular/platform-browser';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { vi } from 'vitest';
import type {
  DialogAction,
  DialogCancelAction,
  DialogTone,
} from './dialog-action';
import {
  DialogFrame,
  DialogNote,
  DialogTabs,
  DialogTitleAddon,
} from './dialog-frame';
import {
  clickDialogMenuAction,
  dialogMenuItem,
  openDialogMenu,
} from './testing';

@Component({
  imports: [DialogFrame, DialogNote],
  template: `
    <app-dialog-frame
      [title]="title()"
      [kicker]="kicker()"
      [meta]="meta()"
      [tone]="tone()"
      [closeDisabled]="closeDisabled()"
      [cancelAction]="cancel()"
      [primaryAction]="primary()"
      [menuActions]="menu()"
      (closeRequested)="closed()"
    >
      <p class="body">Contenu</p>
      @if (withNote()) {
        <span appDialogNote data-testid="note">* champs obligatoires</span>
      }
    </app-dialog-frame>
  `,
})
class Host {
  readonly title = signal('Dimanche 15 novembre 2026');
  readonly kicker = signal<string | undefined>('Nouvel événement');
  readonly meta = signal<string | undefined>(undefined);
  readonly tone = signal<DialogTone>('neutral');
  readonly closeDisabled = signal(false);
  readonly cancel = signal<DialogCancelAction | undefined>(undefined);
  readonly primary = signal<DialogAction | undefined>(undefined);
  readonly menu = signal<readonly DialogAction[]>([]);
  readonly withNote = signal(false);
  readonly closed = vi.fn();
}

@Component({
  imports: [DialogFrame],
  template: `
    <app-dialog-frame title="Titre" kicker="Ignoré" meta="Ignorée">
      <p appDialogKicker data-testid="rich-kicker">Match · R1</p>
      <p appDialogMeta data-testid="rich-meta">Dimanche, 14:00</p>
    </app-dialog-frame>
  `,
})
class SlotsHost {}

@Component({
  imports: [DialogFrame],
  template: `
    <app-dialog-frame title="Titre" [primaryAction]="primary">
      <span appDialogNote data-testid="note">* champs obligatoires</span>
    </app-dialog-frame>
  `,
})
class NoImportNoteHost {
  readonly primary: DialogAction = {
    label: 'Enregistrer',
    run: () => undefined,
  };
}

@Component({
  imports: [DialogFrame, DialogTabs],
  template: `
    <app-dialog-frame title="Titre">
      <nav appDialogTabs data-testid="tabs">Onglets</nav>
      <p class="body">Contenu</p>
    </app-dialog-frame>
  `,
})
class TabsHost {}

@Component({
  imports: [DialogFrame, DialogTitleAddon],
  template: `
    <app-dialog-frame title="Iban Duhalde">
      <span appDialogTitleAddon data-testid="addon">Mineur</span>
      <p class="body">Contenu</p>
    </app-dialog-frame>
  `,
})
class TitleAddonHost {}

@Component({
  template: `<button type="button">Annuler</button>`,
})
class OpenedFromMenu {}

function setup() {
  TestBed.configureTestingModule({
    imports: [Host],
    providers: [
      provideNoopAnimations(),
      { provide: MatDialogRef, useValue: {} },
    ],
  });
  const fixture = TestBed.createComponent(Host);
  const host = fixture.componentInstance;
  const el = fixture.nativeElement as HTMLElement;
  const render = () => fixture.detectChanges();
  render();
  const byTestId = (id: string) =>
    el.querySelector(`[data-testid="${id}"]`) as HTMLButtonElement | null;
  /** Bar buttons, menu trigger excluded. */
  const barButtons = () =>
    Array.from(
      el.querySelectorAll<HTMLButtonElement>('mat-dialog-actions button'),
    ).filter((b) => b.dataset['testid'] !== 'dialog-menu');
  return { fixture, host, el, render, byTestId, barButtons };
}

function action(overrides: Partial<DialogAction> = {}): DialogAction {
  return { label: 'Enregistrer', run: vi.fn(), ...overrides };
}

describe('DialogFrame', () => {
  it('renders kicker, title (with mat-dialog-title) and meta', () => {
    const { el, host, render } = setup();
    expect(el.querySelector('.mat-mdc-dialog-title')?.textContent?.trim()).toBe(
      'Dimanche 15 novembre 2026',
    );
    expect(el.querySelector('.app-dialog__kicker')?.textContent?.trim()).toBe(
      'Nouvel événement',
    );
    expect(el.querySelector('.app-dialog__meta')).toBeNull();

    host.meta.set('jean@exemple.fr · email non modifiable');
    render();
    expect(el.querySelector('.app-dialog__meta')?.textContent?.trim()).toBe(
      'jean@exemple.fr · email non modifiable',
    );
  });

  it('projected kicker and meta slots replace the plain inputs', () => {
    TestBed.configureTestingModule({
      imports: [SlotsHost],
      providers: [
        provideNoopAnimations(),
        { provide: MatDialogRef, useValue: {} },
      ],
    });
    const fixture = TestBed.createComponent(SlotsHost);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    const head = el.querySelector('.app-dialog__head') as HTMLElement;
    expect(head.querySelector('[data-testid="rich-kicker"]')).not.toBeNull();
    expect(head.querySelector('[data-testid="rich-meta"]')).not.toBeNull();
    expect(head.textContent).not.toContain('Ignoré');
    expect(el.querySelector('.app-dialog__kicker')).toBeNull();
    expect(el.querySelector('.app-dialog__meta')).toBeNull();
    // The projected meta is styled by attribute, like the frame's own line.
    expect(
      head.querySelector('.app-dialog__heading > [appDialogMeta]'),
    ).not.toBeNull();
    const css = Array.from(document.querySelectorAll('style'))
      .map((st) => st.textContent)
      .join('\n');
    expect(css).toMatch(/\.app-dialog \[appDialogMeta\]/);
  });

  it('danger tone colours the kicker and shows the bar', () => {
    const { el, host, render } = setup();
    const frame = el.querySelector('app-dialog-frame') as HTMLElement;
    expect(el.querySelector('.app-dialog__bar')).toBeNull();
    expect(frame.classList).not.toContain('app-dialog--danger');

    host.tone.set('danger');
    render();
    expect(
      el.querySelector('.app-dialog__head .app-dialog__bar'),
    ).not.toBeNull();
    expect(frame.classList).toContain('app-dialog--danger');
  });

  it('close cross emits closeRequested; disabled when closeDisabled', () => {
    const { host, render, byTestId } = setup();
    const cross = byTestId('dialog-close') as HTMLButtonElement;
    expect(cross.getAttribute('aria-label')).toBe('Fermer');
    expect(cross.querySelector('mat-icon')?.textContent?.trim()).toBe('close');
    cross.click();
    expect(host.closed).toHaveBeenCalledTimes(1);

    host.closed.mockClear();
    host.closeDisabled.set(true);
    render();
    expect(cross.disabled).toBe(true);
    cross.click();
    expect(host.closed).not.toHaveBeenCalled();
  });

  it('« Annuler » : libellé fixé par le cadre, avant le principal', () => {
    const { host, render, barButtons } = setup();
    const cancel: DialogCancelAction = { testId: 'cancel', run: vi.fn() };
    const primary = action({ label: 'Enregistrer', testId: 'save' });
    host.cancel.set(cancel);
    host.primary.set(primary);
    render();

    const [first, second, ...rest] = barButtons();
    expect(rest).toHaveLength(0);
    expect(first.hasAttribute('mat-stroked-button')).toBe(true);
    expect(first.dataset['testid']).toBe('cancel');
    expect(first.textContent?.trim()).toBe('Annuler');
    expect(second.hasAttribute('mat-flat-button')).toBe(true);
    expect(second.dataset['testid']).toBe('save');
    expect(second.textContent?.trim()).toBe('Enregistrer');

    first.click();
    expect(cancel.run).toHaveBeenCalledTimes(1);
    second.click();
    expect(primary.run).toHaveBeenCalledTimes(1);
  });

  it('« Annuler » désactivé ne lance rien', () => {
    const { host, render, byTestId } = setup();
    const cancel: DialogCancelAction = {
      testId: 'cancel',
      disabled: true,
      run: vi.fn(),
    };
    host.cancel.set(cancel);
    host.primary.set(action({ testId: 'save' }));
    render();
    const button = byTestId('cancel') as HTMLButtonElement;
    expect(button.hasAttribute('disabled')).toBe(true);
    button.click();
    expect(cancel.run).not.toHaveBeenCalled();
  });

  it('« Annuler » sans principal : ni bouton ni barre', () => {
    const { host, render, el, byTestId } = setup();
    host.cancel.set({ testId: 'cancel', run: vi.fn() });
    render();
    expect(byTestId('cancel')).toBeNull();
    expect(el.querySelector('mat-dialog-actions')).toBeNull();
  });

  it('menu seul : la barre ne contient que le ⋮', () => {
    const { host, render, el, barButtons, byTestId } = setup();
    host.menu.set([action({ label: 'Modifier', testId: 'edit' })]);
    render();
    expect(el.querySelector('mat-dialog-actions')).not.toBeNull();
    expect(barButtons()).toHaveLength(0);
    expect(byTestId('dialog-menu')).not.toBeNull();
    // Material aligns the bar to the end: the ⋮ alone must stay on the left,
    // where it sits beside buttons (the spacer is hidden on mobile).
    expect(
      getComputedStyle(el.querySelector('mat-dialog-actions') as Element)
        .justifyContent,
    ).toBe('flex-start');
  });

  it('renders the action icon before the label', () => {
    const { host, render, byTestId } = setup();
    host.primary.set(
      action({ label: 'Copier le lien', testId: 'copy', icon: 'content_copy' }),
    );
    render();
    expect(
      byTestId('copy')?.querySelector('mat-icon')?.textContent?.trim(),
    ).toBe('content_copy');
  });

  it('a disabled action does not run', () => {
    const { host, render, byTestId } = setup();
    const primary = action({ testId: 'save', disabled: true });
    host.primary.set(primary);
    render();
    const button = byTestId('save') as HTMLButtonElement;
    expect(button.hasAttribute('disabled')).toBe(true);
    button.click();
    expect(primary.run).not.toHaveBeenCalled();
  });

  it('a disabledReason action shows the tooltip and never runs', async () => {
    const { fixture, host, render, byTestId } = setup();
    const reason =
      'Aucune séance à créer : ajustez les jours ou la date de fin.';
    const primary = action({ testId: 'save', disabledReason: reason });
    host.primary.set(primary);
    render();
    const button = byTestId('save') as HTMLButtonElement;
    expect(button.getAttribute('aria-disabled')).toBe('true');
    expect(button.querySelector('mat-icon')?.textContent?.trim()).toBe('info');

    button.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    await new Promise((resolve) => setTimeout(resolve));
    await fixture.whenStable();
    expect(primary.run).not.toHaveBeenCalled();
    const overlay = TestBed.inject(OverlayContainer).getContainerElement();
    expect(overlay.textContent).toContain(reason);
  });

  it('busy sets aria-busy', () => {
    const { host, render, byTestId } = setup();
    host.primary.set(action({ testId: 'save' }));
    render();
    expect(byTestId('save')?.hasAttribute('aria-busy')).toBe(false);
    host.primary.set(action({ testId: 'save', busy: true }));
    render();
    expect(byTestId('save')?.getAttribute('aria-busy')).toBe('true');
  });

  it('initialFocus sets cdkfocusinitial', () => {
    const { host, render, byTestId } = setup();
    host.cancel.set({ testId: 'cancel', run: vi.fn() });
    host.primary.set(action({ testId: 'copy', initialFocus: true }));
    render();
    expect(byTestId('copy')?.hasAttribute('cdkfocusinitial')).toBe(true);
    expect(byTestId('cancel')?.hasAttribute('cdkfocusinitial')).toBe(false);
  });

  it('note slot renders in the bar', () => {
    const { host, render, el } = setup();
    host.primary.set(action({ testId: 'save' }));
    host.withNote.set(true);
    render();
    const note = el.querySelector(
      'mat-dialog-actions .app-dialog__note [data-testid="note"]',
    );
    expect(note?.textContent?.trim()).toBe('* champs obligatoires');
  });

  it('no actions → no buttons', () => {
    const { host, render, el, barButtons } = setup();
    expect(el.querySelector('mat-dialog-actions')).toBeNull();

    host.withNote.set(true);
    render();
    expect(el.querySelector('mat-dialog-actions')).not.toBeNull();
    expect(barButtons()).toHaveLength(0);
  });

  it('a note projected without importing DialogNote still shows in the bar', () => {
    TestBed.configureTestingModule({
      imports: [NoImportNoteHost],
      providers: [
        provideNoopAnimations(),
        { provide: MatDialogRef, useValue: {} },
      ],
    });
    const fixture = TestBed.createComponent(NoImportNoteHost);
    fixture.detectChanges();
    expect(
      (fixture.nativeElement as HTMLElement).querySelector(
        'mat-dialog-actions .app-dialog__note [data-testid="note"]',
      ),
    ).not.toBeNull();
  });

  it('activate does not run a disabled action (guard, bypassing the native button)', () => {
    const { fixture } = setup();
    const frame = fixture.debugElement.query(By.directive(DialogFrame))
      .componentInstance as {
      activate(a: DialogAction, t: unknown): void;
    };
    const disabled = action({ disabled: true });
    frame.activate(disabled, { show: vi.fn() });
    expect(disabled.run).not.toHaveBeenCalled();
    const enabled = action();
    frame.activate(enabled, { show: vi.fn() });
    expect(enabled.run).toHaveBeenCalledTimes(1);
  });

  it('the danger bar is decorative (aria-hidden)', () => {
    const { host, render, el } = setup();
    host.tone.set('danger');
    render();
    expect(
      el.querySelector('.app-dialog__bar')?.getAttribute('aria-hidden'),
    ).toBe('true');
  });

  describe('Autres actions menu', () => {
    const trigger = (el: HTMLElement) =>
      el.querySelector<HTMLButtonElement>('[data-testid="dialog-menu"]');

    it('no menu trigger without menuActions', () => {
      const { el } = setup();
      expect(trigger(el)).toBeNull();
    });

    it('menu trigger has aria-label "Autres actions" and a more_vert icon', () => {
      const { host, render, el } = setup();
      host.menu.set([action({ testId: 'a' })]);
      render();
      expect(trigger(el)?.getAttribute('aria-label')).toBe('Autres actions');
      expect(trigger(el)?.querySelector('mat-icon')?.textContent?.trim()).toBe(
        'more_vert',
      );
    });

    it('danger items come last after a separator', async () => {
      const { fixture, host, render } = setup();
      host.menu.set([
        action({ label: 'A', testId: 'a', danger: true }),
        action({ label: 'B', testId: 'b' }),
        action({ label: 'C', testId: 'c' }),
      ]);
      render();
      await openDialogMenu(fixture);
      const panel = TestBed.inject(OverlayContainer).getContainerElement();
      const parts = Array.from(
        panel.querySelectorAll<HTMLElement>(
          '[mat-menu-item], .app-dialog__menu-sep',
        ),
      );
      expect(parts.map((p) => p.dataset['testid'] ?? 'sep')).toEqual([
        'b',
        'c',
        'sep',
        'a',
      ]);
      expect(
        dialogMenuItem('a')?.classList.contains(
          'app-dialog__menu-item--danger',
        ),
      ).toBe(true);
      expect(
        dialogMenuItem('b')?.classList.contains(
          'app-dialog__menu-item--danger',
        ),
      ).toBe(false);
    });

    it('clicking an item runs it', async () => {
      const { fixture, host, render } = setup();
      const a = action({ label: 'Copier', testId: 'copy' });
      host.menu.set([a]);
      render();
      await clickDialogMenuAction(fixture, 'copy');
      expect(a.run).toHaveBeenCalledTimes(1);
    });

    it('a dialog opened from an item gives the focus back to the menu trigger when it closes', async () => {
      const { fixture, host, render, el } = setup();
      const dialog = TestBed.inject(MatDialog);
      let opened: MatDialogRef<OpenedFromMenu> | undefined;
      host.menu.set([
        action({
          label: 'Supprimer',
          testId: 'del',
          run: () => (opened = dialog.open(OpenedFromMenu)),
        }),
      ]);
      render();
      trigger(el)?.focus();
      await clickDialogMenuAction(fixture, 'del');
      fixture.detectChanges();
      await fixture.whenStable();
      expect(opened).toBeDefined();
      opened?.close();
      fixture.detectChanges();
      await fixture.whenStable();
      expect(document.activeElement).toBe(trigger(el));
    });

    it('closing the menu without picking an item runs nothing', async () => {
      const { fixture, host, render } = setup();
      const a = action({ label: 'Copier', testId: 'copy' });
      host.menu.set([a]);
      render();
      await openDialogMenu(fixture);
      TestBed.inject(OverlayContainer)
        .getContainerElement()
        .querySelector<HTMLElement>('.cdk-overlay-backdrop')
        ?.click();
      fixture.detectChanges();
      await fixture.whenStable();
      expect(a.run).not.toHaveBeenCalled();
    });

    it('item with disabledReason is aria-disabled, not natively disabled, and shows the reason', async () => {
      const { fixture, host, render } = setup();
      const a = action({
        label: 'Supprimer',
        testId: 'del',
        disabledReason: 'Des membres sont inscrits.',
      });
      host.menu.set([a]);
      render();
      await openDialogMenu(fixture);
      const item = dialogMenuItem('del');
      expect(item?.hasAttribute('disabled')).toBe(false);
      expect(item?.getAttribute('aria-disabled')).toBe('true');
      // Style hook cancelling Material's dimming (jsdom cannot compute it).
      expect(item?.classList.contains('app-dialog__menu-item--blocked')).toBe(
        true,
      );
      expect(
        item?.querySelector('.app-dialog__menu-reason')?.textContent?.trim(),
      ).toBe('Des membres sont inscrits.');
    });

    it('item with disabledReason is reached by the keyboard, so its reason is read', async () => {
      const { fixture, host, render } = setup();
      host.menu.set([
        action({ label: 'Copier', testId: 'copy' }),
        action({
          label: 'Supprimer',
          testId: 'del',
          danger: true,
          disabledReason: 'Des membres sont inscrits.',
        }),
      ]);
      render();
      await openDialogMenu(fixture);
      dialogMenuItem('copy')?.focus();
      document.body.dispatchEvent(
        new KeyboardEvent('keydown', {
          key: 'ArrowDown',
          keyCode: 40,
          bubbles: true,
        }),
      );
      fixture.detectChanges();
      expect(document.activeElement).toBe(dialogMenuItem('del'));
    });

    it('clicking an item with disabledReason never runs it and keeps the menu open', async () => {
      const { fixture, host, render } = setup();
      const a = action({
        label: 'Supprimer',
        testId: 'del',
        disabledReason: 'Des membres sont inscrits.',
      });
      host.menu.set([a]);
      render();
      await clickDialogMenuAction(fixture, 'del');
      fixture.detectChanges();
      expect(a.run).not.toHaveBeenCalled();
      expect(
        TestBed.inject(OverlayContainer)
          .getContainerElement()
          .querySelector('.mat-mdc-menu-panel'),
      ).not.toBeNull();
    });

    it('an item whose reason goes away is no longer aria-disabled and runs', async () => {
      const { fixture, host, render } = setup();
      const blocked = action({
        label: 'Supprimer',
        testId: 'del',
        disabledReason: 'Des membres sont inscrits.',
      });
      host.menu.set([blocked]);
      render();
      const free = action({ label: 'Supprimer', testId: 'del' });
      host.menu.set([free]);
      render();
      await openDialogMenu(fixture);
      expect(dialogMenuItem('del')?.getAttribute('aria-disabled')).toBe(
        'false',
      );
      dialogMenuItem('del')?.click();
      expect(free.run).toHaveBeenCalledTimes(1);
    });

    it('item disabled without reason shows no reason line and does not run', async () => {
      const { fixture, host, render } = setup();
      const a = action({ label: 'Copier', testId: 'copy', disabled: true });
      host.menu.set([a]);
      render();
      await openDialogMenu(fixture);
      const item = dialogMenuItem('copy');
      expect(item?.disabled).toBe(true);
      expect(item?.querySelector('.app-dialog__menu-reason')).toBeNull();
      expect(item?.classList.contains('app-dialog__menu-item--blocked')).toBe(
        false,
      );
      item?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      await fixture.whenStable();
      expect(a.run).not.toHaveBeenCalled();
    });
  });

  it('projects the content into mat-dialog-content', () => {
    const { el } = setup();
    expect(
      el.querySelector('mat-dialog-content.app-dialog__content .body'),
    ).not.toBeNull();
  });

  it('l’emplacement d’onglets se place entre l’en-tête et le contenu', () => {
    TestBed.configureTestingModule({
      imports: [TabsHost],
      providers: [
        provideNoopAnimations(),
        { provide: MatDialogRef, useValue: {} },
      ],
    });
    const fixture = TestBed.createComponent(TabsHost);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    const tabs = el.querySelector('[data-testid="tabs"]') as HTMLElement;
    const head = el.querySelector('.app-dialog__head') as HTMLElement;
    const content = el.querySelector('mat-dialog-content') as HTMLElement;
    expect(content.contains(tabs)).toBe(false);
    expect(
      head.compareDocumentPosition(tabs) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(
      tabs.compareDocumentPosition(content) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(content.textContent).toContain('Contenu');
  });

  it('projette [appDialogTitleAddon] dans le titre, après le texte', () => {
    TestBed.configureTestingModule({
      imports: [TitleAddonHost],
      providers: [
        provideNoopAnimations(),
        { provide: MatDialogRef, useValue: {} },
      ],
    });
    const fixture = TestBed.createComponent(TitleAddonHost);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    const title = el.querySelector('h2.app-dialog__title') as HTMLElement;
    const addon = el.querySelector('[data-testid="addon"]') as HTMLElement;
    expect(title.contains(addon)).toBe(true);
    expect(title.firstChild?.textContent?.trim()).toBe('Iban Duhalde');
    expect(title.lastElementChild).toBe(addon);
    expect(title.textContent?.replace(/\s+/g, ' ').trim()).toBe(
      'Iban Duhalde Mineur',
    );
    expect(el.querySelector('mat-dialog-content')?.contains(addon)).toBe(false);
  });
});
