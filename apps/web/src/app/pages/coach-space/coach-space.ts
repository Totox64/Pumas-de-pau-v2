import { Component } from '@angular/core';

/**
 * Page de démonstration protégée, réservée au rôle `coach`, branchée via
 * `roleGuard('coach')` (US-001). Ne porte aucun contenu métier réel : elle
 * sert uniquement à prouver le critère d'acceptation « un compte avec le
 * rôle `coach` accède aux écrans de gestion d'équipe ».
 */
@Component({
  selector: 'app-coach-space',
  template: `<p>
    Espace coach : gestion d'équipe (accès réservé au rôle coach).
  </p>`,
})
export class CoachSpace {}
