/** OS mobile déduit côté client, pour l'UX d'installation PWA (DT-037). */
export type Plateforme = 'android' | 'ios' | 'autre';

/**
 * Heuristique assumée (DT-037) : User-Agent Android / iOS, plus le cas de
 * l'iPad en mode « site de bureau » (se présente en `MacIntel` **tactile**).
 * Ne sert qu'à choisir un guide et à afficher un bouton — jamais à décider
 * d'un droit (DT-006 : l'autorisation reste côté serveur).
 */
export function detecterPlateforme(
  userAgent: string,
  platform: string,
  maxTouchPoints: number,
): Plateforme {
  if (/android/i.test(userAgent)) {
    return 'android';
  }
  if (/iPad|iPhone|iPod/.test(userAgent)) {
    return 'ios';
  }
  if (platform === 'MacIntel' && maxTouchPoints > 1) {
    return 'ios';
  }
  return 'autre';
}
