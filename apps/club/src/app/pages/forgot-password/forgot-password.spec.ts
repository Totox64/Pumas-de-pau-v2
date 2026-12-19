import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { HttpErrorResponse } from '@angular/common/http';
import { Subject, of, throwError } from 'rxjs';
import { vi } from 'vitest';
import { PasswordResetService } from '../../core/auth/password-reset.service';
import { ForgotPassword } from './forgot-password';

const SUMMARY =
  "Indiquez l'adresse e-mail de votre compte. Le bureau du club sera prévenu et vous transmettra un lien pour choisir un nouveau mot de passe.";
const SENT =
  'Demande envoyée. Si un compte existe avec cette adresse, le bureau du club est prévenu. Un membre du bureau vous transmettra un lien, valable 24 heures, pour choisir un nouveau mot de passe.';

function setup(request = vi.fn().mockReturnValue(of(undefined))) {
  TestBed.configureTestingModule({
    imports: [ForgotPassword],
    providers: [
      provideRouter([]),
      provideNoopAnimations(),
      { provide: PasswordResetService, useValue: { request } },
    ],
  });
  const fixture = TestBed.createComponent(ForgotPassword);
  fixture.detectChanges();
  return { fixture, request, el: fixture.nativeElement as HTMLElement };
}

function type(fixture: ComponentFixture<ForgotPassword>, value: string) {
  const input = (fixture.nativeElement as HTMLElement).querySelector(
    'input[type="email"]',
  ) as HTMLInputElement;
  input.value = value;
  input.dispatchEvent(new Event('input'));
  fixture.detectChanges();
}

function submit(fixture: ComponentFixture<ForgotPassword>) {
  const form = (fixture.nativeElement as HTMLElement).querySelector(
    'form',
  ) as HTMLFormElement;
  form.dispatchEvent(new Event('submit'));
  fixture.detectChanges();
}

const button = (el: HTMLElement) =>
  el.querySelector('button[type="submit"]') as HTMLButtonElement;

describe('ForgotPassword (page mot de passe oublié — DF-020)', () => {
  it('cadre la page en largeur slim', () => {
    const { fixture } = setup();
    const host = (fixture.nativeElement as HTMLElement).querySelector(
      'app-page',
    );
    expect(host?.classList.contains('page--slim')).toBe(true);
  });

  it('affiche le sur-titre, le titre, le résumé, le champ, le bouton et le lien de retour', () => {
    const { el } = setup();
    expect(el.textContent).toContain('Mon compte');
    expect(el.textContent).toContain('Mot de passe oublié');
    expect(el.textContent).toContain(SUMMARY);
    expect(el.querySelector('mat-label')?.textContent).toBe('Email');
    expect(button(el).textContent).toContain('Envoyer la demande');
    const link = el.querySelector('a[routerLink="/login"]');
    expect(link?.textContent).toContain('Retour à la connexion');
  });

  it("refuse un envoi à vide : « L'email est requis. », aucun appel", () => {
    const { fixture, el, request } = setup();
    submit(fixture);
    expect(el.textContent).toContain("L'email est requis.");
    expect(request).not.toHaveBeenCalled();
  });

  it("refuse un e-mail mal formé : « Format d'email invalide. », aucun appel", () => {
    const { fixture, el, request } = setup();
    type(fixture, 'sophie@');
    submit(fixture);
    expect(el.textContent).toContain("Format d'email invalide.");
    expect(request).not.toHaveBeenCalled();
  });

  it("envoie la demande une fois et désactive le bouton pendant l'envoi", () => {
    const pending = new Subject<void>();
    const { fixture, el, request } = setup(
      vi.fn().mockReturnValue(pending.asObservable()),
    );
    type(fixture, 's.bidegain@example.com');
    submit(fixture);
    expect(request).toHaveBeenCalledTimes(1);
    expect(request).toHaveBeenCalledWith('s.bidegain@example.com');
    expect(button(el).disabled).toBe(true);
  });

  it('après succès, remplace le formulaire et le résumé par la confirmation', () => {
    const { fixture, el } = setup();
    type(fixture, 's.bidegain@example.com');
    submit(fixture);
    expect(el.querySelector('form')).toBeNull();
    expect(el.textContent).not.toContain(SUMMARY);
    const status = el.querySelector('[role="status"]');
    expect(status?.textContent?.replace(/\s+/g, ' ')).toContain(SENT);
    expect(el.querySelector('a[routerLink="/login"]')?.textContent).toContain(
      'Retour à la connexion',
    );
  });

  it("après échec, affiche l'alerte, garde le formulaire et l'e-mail, réactive le bouton", () => {
    const { fixture, el } = setup(
      vi
        .fn()
        .mockReturnValue(
          throwError(() => new HttpErrorResponse({ status: 500 })),
        ),
    );
    type(fixture, 's.bidegain@example.com');
    submit(fixture);
    expect(el.querySelector('[role="alert"]')?.textContent).toContain(
      "La demande n'a pas pu être envoyée. Réessayez.",
    );
    expect(
      (el.querySelector('input[type="email"]') as HTMLInputElement).value,
    ).toBe('s.bidegain@example.com');
    expect(button(el).disabled).toBe(false);
  });
});
