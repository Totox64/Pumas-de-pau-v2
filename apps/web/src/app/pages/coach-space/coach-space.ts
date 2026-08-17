import { Component } from '@angular/core';

/**
 * Page de démonstration protégée, réservée au cercle `coach-staff` (et
 * au-dessus — `bureau-admin`), branchée via `circleGuard('coach-staff')`
 * (US-001). Ne porte aucun contenu métier réel : elle sert uniquement à
 * prouver le critère d'acceptation « un `coach-staff` accède aux écrans de
 * gestion d'équipe ».
 */
@Component({
  selector: 'app-coach-space',
  template: `<p>Espace coach : gestion d'équipe (accès coach-staff et plus).</p>`,
})
export class CoachSpace {}
