import { Component } from '@angular/core';

/**
 * Page « accès refusé » (US-001, critère « coach-staff n'atteint pas les
 * écrans bureau-admin ») : cible de redirection de `circleGuard` quand un
 * utilisateur **connecté** n'a pas le cercle requis (à distinguer de la
 * redirection `/login`, réservée aux visiteurs non connectés).
 */
@Component({
  selector: 'app-access-denied',
  template: `
    <p>Accès refusé : votre rôle ne permet pas de consulter cette page.</p>
  `,
})
export class AccessDenied {}
