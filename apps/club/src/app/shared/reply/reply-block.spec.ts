import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ReplyBadge } from './reply-badge';
import { ReplyBlock } from './reply-block';
import type { ReplyChoice } from './reply-choice';
import type { ReplyPick, ReplyRow } from './reply-row';

const PRESENT_ABSENT = (current: string | null): readonly ReplyChoice[] => [
  {
    id: 'present',
    label: 'Présent',
    tone: 'present',
    on: current === 'present',
  },
  { id: 'absent', label: 'Absent', tone: 'absent', on: current === 'absent' },
];

const ME: ReplyRow = {
  key: 'me',
  label: 'Ma présence',
  who: 'Moi',
  choices: PRESENT_ABSENT('present'),
  toAnswer: false,
};

const KID: ReplyRow = {
  key: 'kid',
  label: 'Présence de Jade',
  who: 'Jade',
  choices: PRESENT_ABSENT(null),
  toAnswer: true,
};

@Component({
  imports: [ReplyBlock, ReplyBadge],
  template: `<app-reply-block
    [title]="title()"
    [until]="until()"
    [rows]="rows()"
    [disabled]="disabled()"
    [pending]="pending()"
    (choose)="chosen.push($event)"
    ><ng-template appReplyBadge let-key
      ><span data-testid="badge">{{ key }}</span></ng-template
    ></app-reply-block
  >`,
})
class Host {
  readonly title = signal('Ma présence');
  readonly until = signal<string | null>('Modifiable jusqu’au début du match');
  readonly rows = signal<readonly ReplyRow[]>([ME]);
  readonly disabled = signal(false);
  readonly pending = signal<ReplyPick | null>(null);
  readonly chosen: ReplyPick[] = [];
}

describe('ReplyBlock', () => {
  function render(setup: (host: Host) => void = () => undefined) {
    TestBed.configureTestingModule({ imports: [Host] });
    const fixture = TestBed.createComponent(Host);
    setup(fixture.componentInstance);
    fixture.detectChanges();
    return {
      fixture,
      host: fixture.componentInstance,
      el: fixture.nativeElement as HTMLElement,
    };
  }
  const btn = (scope: ParentNode, id: string) =>
    scope.querySelector(`[data-testid="choice-${id}"]`) as HTMLButtonElement;
  const row = (el: HTMLElement, key: string) =>
    el.querySelector(`[data-testid="reply-${key}"]`) as HTMLElement;
  const text = (node: Element | null) =>
    node?.textContent?.replace(/\s+/g, ' ').trim() ?? '';

  it('une personne : le titre la nomme, le délai à droite, pas de ligne nommée', () => {
    const { el } = render();
    expect(text(el.querySelector('h3'))).toBe('Ma présence');
    expect(text(el.querySelector('.reply__until'))).toBe(
      'Modifiable jusqu’au début du match',
    );
    expect(el.querySelector('.reply__who')).toBeNull();
  });

  it('deux boutons, chacun avec son icône ; le choix courant porte la couleur du statut', () => {
    const { el } = render();
    const on = btn(el, 'present');
    expect(on.type).toBe('button');
    expect(on.classList).toContain('reply__choice--present');
    expect(on.classList).toContain('reply__choice--on');
    expect(on.getAttribute('aria-pressed')).toBe('true');
    expect(text(on.querySelector('mat-icon'))).toBe('check');
    const off = btn(el, 'absent');
    expect(off.classList).toContain('reply__choice--absent');
    expect(off.classList).not.toContain('reply__choice--on');
    expect(off.getAttribute('aria-pressed')).toBe('false');
    expect(text(off.querySelector('mat-icon'))).toBe('close');
  });

  it('sans réponse : aucun bouton coloré, pastille « Réponse attendue » dans le titre', () => {
    const { el } = render((h) => h.rows.set([{ ...ME, ...KID, key: 'me' }]));
    const dot = el.querySelector('h3 .reply__dot');
    expect(dot?.getAttribute('role')).toBe('img');
    expect(dot?.getAttribute('aria-label')).toBe('Réponse attendue');
    expect(el.querySelector('.reply__choice--on')).toBeNull();
  });

  it('plusieurs personnes : titre de carte, une ligne par personne, nom puis boutons, pastille devant le nom', () => {
    const { el } = render((h) => {
      h.title.set('Présences');
      h.rows.set([ME, KID]);
    });
    expect(text(el.querySelector('h3'))).toBe('Présences');
    expect(el.querySelector('h3 .reply__dot')).toBeNull();
    expect(el.querySelector('.reply__rows--multi')).not.toBeNull();
    expect(
      Array.from(el.querySelectorAll('.reply__who')).map((w) => text(w)),
    ).toEqual(['Moi', 'Jade']);
    expect(row(el, 'me').querySelector('.reply__dot')).toBeNull();
    expect(
      row(el, 'kid').querySelector('.reply__who .reply__dot'),
    ).not.toBeNull();
    expect(
      row(el, 'me').querySelector('[role="group"]')?.getAttribute('aria-label'),
    ).toBe('Ma présence');
    expect(
      row(el, 'kid')
        .querySelector('[role="group"]')
        ?.getAttribute('aria-label'),
    ).toBe('Présence de Jade');
  });

  it('un clic émet la ligne et le choix', () => {
    const { el, host } = render();
    btn(el, 'absent').click();
    expect(host.chosen).toEqual([{ rowKey: 'me', choiceId: 'absent' }]);
  });

  it('cliquer la réponse courante n’émet rien', () => {
    const { el, host } = render();
    btn(el, 'present').click();
    expect(host.chosen).toEqual([]);
  });

  it('envoi : tout est désactivé, seul le bouton visé est coloré et porte la roue', () => {
    const { el } = render((h) => {
      h.disabled.set(true);
      h.pending.set({ rowKey: 'me', choiceId: 'absent' });
    });
    const buttons = Array.from(el.querySelectorAll('button'));
    expect(buttons.length).toBe(2);
    expect(
      buttons.every((b) => b.getAttribute('aria-disabled') === 'true'),
    ).toBe(true);
    const busy = btn(el, 'absent');
    expect(busy.classList).toContain('reply__choice--busy');
    expect(busy.querySelector('.reply__spin')).not.toBeNull();
    expect(btn(el, 'present').classList).not.toContain('reply__choice--on');
    expect(btn(el, 'present').querySelector('.reply__spin')).toBeNull();
    expect(el.querySelector('[role="group"]')?.getAttribute('aria-busy')).toBe(
      'true',
    );
  });

  it('réponse fermée, une personne : badge dans l’en-tête, ni boutons ni délai', () => {
    const { el } = render((h) => {
      h.until.set(null);
      h.rows.set([{ ...ME, choices: [] }]);
    });
    expect(text(el.querySelector('.reply__head [data-testid="badge"]'))).toBe(
      'me',
    );
    expect(el.querySelector('button')).toBeNull();
    expect(el.querySelector('.reply__until')).toBeNull();
  });

  it('réponse fermée, une personne avec délai fourni : l’absence de choix masque le délai', () => {
    const { el } = render((h) => h.rows.set([{ ...ME, choices: [] }]));
    expect(el.querySelector('.reply__until')).toBeNull();
    expect(el.querySelector('button')).toBeNull();
    expect(text(el.querySelector('.reply__head [data-testid="badge"]'))).toBe(
      'me',
    );
  });

  it('aucune ligne : le titre seul, sans délai, réponse ni badge', () => {
    const { el } = render((h) => h.rows.set([]));
    expect(text(el.querySelector('h3'))).toBe('Ma présence');
    expect(el.querySelector('.reply__until')).toBeNull();
    expect(el.querySelector('.reply__rows')).toBeNull();
    expect(el.querySelector('button')).toBeNull();
    expect(el.querySelector('[data-testid="badge"]')).toBeNull();
  });

  it('réponse fermée, plusieurs personnes : badge sur la ligne fermée', () => {
    const { el } = render((h) => {
      h.title.set('Présences');
      h.rows.set([{ ...ME, choices: [] }, KID]);
    });
    expect(text(row(el, 'me').querySelector('[data-testid="badge"]'))).toBe(
      'me',
    );
    expect(row(el, 'me').querySelector('button')).toBeNull();
    expect(row(el, 'kid').querySelectorAll('button').length).toBe(2);
    expect(row(el, 'kid').querySelector('[data-testid="badge"]')).toBeNull();
    expect(el.querySelector('.reply__until')).not.toBeNull();
  });

  it('trois choix : classe d’empilement', () => {
    const { fixture, el, host } = render();
    expect(el.querySelector('.reply__choices--stack')).toBeNull();
    host.rows.set([
      {
        key: 'officials',
        label: 'Mon officiat',
        who: '',
        toAnswer: false,
        choices: [
          {
            id: 'present:arbitre',
            label: 'Présent Arbitre',
            tone: 'present',
            on: false,
          },
          {
            id: 'present:scoreur',
            label: 'Présent Scoreur',
            tone: 'present',
            on: true,
          },
          { id: 'absent', label: 'Absent', tone: 'absent', on: false },
        ],
      },
    ]);
    fixture.detectChanges();
    expect(el.querySelector('.reply__choices--stack')).not.toBeNull();
  });

  // jsdom does not resolve `flex`: the rule is checked in the style sheet.
  it('trois choix : largeurs égales, comme avec deux choix', () => {
    const scss = readFileSync(join(__dirname, 'reply-block.scss'), 'utf-8');
    expect(scss).toMatch(/^\.reply__choice \{[^}]*\sflex: 1 1 0;/m);
    expect(scss).not.toMatch(/\.reply__choice \{[^}]*\sflex: 1 1 auto;/);
  });

  // Keeps « Présent Scoreur » on one line in cards narrower than the 592 px of
  // the dialog, down to about 550 px (scrollbar, viewport near 600 px).
  it('trois choix : marges latérales resserrées, pour des libellés sur une ligne', () => {
    const scss = readFileSync(join(__dirname, 'reply-block.scss'), 'utf-8');
    expect(scss).toMatch(
      /^\.reply__choices--stack \.reply__choice \{\s*padding-inline: var\(--space-3\);/m,
    );
  });

  it('réponse enregistrée sans choix courant : badge dans l’en-tête, boutons conservés', () => {
    const { el } = render((h) =>
      h.rows.set([{ ...ME, choices: PRESENT_ABSENT(null), toAnswer: false }]),
    );
    expect(text(el.querySelector('.reply__head [data-testid="badge"]'))).toBe(
      'me',
    );
    expect(el.querySelector('.reply__until')).not.toBeNull();
    expect(el.querySelectorAll('button').length).toBe(2);
  });

  it('plusieurs personnes : badge sur la ligne répondue sans choix courant', () => {
    const { el } = render((h) => {
      h.title.set('Présences');
      h.rows.set([{ ...ME, choices: PRESENT_ABSENT(null) }, KID]);
    });
    expect(text(row(el, 'me').querySelector('[data-testid="badge"]'))).toBe(
      'me',
    );
    expect(row(el, 'me').querySelectorAll('button').length).toBe(2);
    expect(row(el, 'kid').querySelector('[data-testid="badge"]')).toBeNull();
  });

  it('la couleur et l’icône suivent le ton du choix, pas son identifiant', () => {
    const { el } = render((h) =>
      h.rows.set([
        {
          ...ME,
          choices: [{ id: 'x', label: 'X', tone: 'absent', on: true }],
        },
      ]),
    );
    const b = btn(el, 'x');
    expect(b.classList).toContain('reply__choice--absent');
    expect(text(b.querySelector('mat-icon'))).toBe('close');
  });

  it('envoi : le bouton cliqué garde le focus et ne réémet pas', () => {
    const { fixture, el, host } = render();
    const absent = btn(el, 'absent');
    absent.focus();
    host.pending.set({ rowKey: 'me', choiceId: 'absent' });
    fixture.detectChanges();
    expect(document.activeElement).toBe(absent);
    expect(absent.disabled).toBe(false);
    absent.click();
    expect(host.chosen).toEqual([]);
  });

  it('envoi sur une autre ligne : la réponse courante garde sa couleur', () => {
    const { el } = render((h) => {
      h.rows.set([ME, KID]);
      h.disabled.set(true);
      h.pending.set({ rowKey: 'kid', choiceId: 'absent' });
    });
    expect(btn(row(el, 'me'), 'present').classList).toContain(
      'reply__choice--on',
    );
    expect(btn(row(el, 'me'), 'present').getAttribute('aria-disabled')).toBe(
      'true',
    );
  });

  it('verrouillée sans envoi : la réponse courante garde sa couleur', () => {
    const { el } = render((h) => h.disabled.set(true));
    expect(btn(el, 'present').classList).toContain('reply__choice--on');
  });

  it('un envoi en cours suffit à désactiver les boutons', () => {
    const { el } = render((h) =>
      h.pending.set({ rowKey: 'me', choiceId: 'absent' }),
    );
    expect(
      Array.from(el.querySelectorAll('button')).every(
        (b) => b.getAttribute('aria-disabled') === 'true',
      ),
    ).toBe(true);
    expect(btn(el, 'absent').classList).toContain('reply__choice--busy');
  });
});
