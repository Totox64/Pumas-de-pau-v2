import type { Plateforme } from './plateforme';

/** Système visé par un guide d'installation (valeurs de `?os=`, DT-037). */
export type Os = Exclude<Plateforme, 'autre'>;

/** Guides disponibles sur /installation, présélectionnables par `?os=`. */
export const OS_GUIDES: readonly Os[] = ['android', 'ios'];

/** Valeur de `?os=` reconnue (sinon la détection de plateforme décide). */
export function estOs(value: unknown): value is Os {
  return OS_GUIDES.includes(value as Os);
}

/**
 * Icône de l'app (asset statique sous `apps/web/public/installation/`),
 * partagée par /installation (« déjà installée ») et /notifications (iOS).
 */
export const ICONE_APP = '/installation/pumas-icone.svg';
