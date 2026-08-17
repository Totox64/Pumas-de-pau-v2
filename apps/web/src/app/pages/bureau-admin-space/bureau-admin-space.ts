import { Component } from '@angular/core';

/**
 * Page de démonstration protégée, réservée au cercle `bureau-admin`, branchée
 * via `circleGuard('bureau-admin')` (US-001). Ne porte aucun contenu métier
 * réel : elle sert uniquement à prouver le critère d'acceptation « un
 * `coach-staff` n'atteint pas les écrans réservés au `bureau-admin` ».
 */
@Component({
  selector: 'app-bureau-admin-space',
  template: `<p>Espace bureau-admin : administration (accès bureau-admin uniquement).</p>`,
})
export class BureauAdminSpace {}
