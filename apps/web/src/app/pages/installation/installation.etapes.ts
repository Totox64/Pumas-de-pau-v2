import type { Plateforme } from '../../core/pwa/plateforme';

/** Système visé par un guide d'installation. */
export type Os = Exclude<Plateforme, 'autre'>;

export interface EtapeInstallation {
  readonly titre: string;
  readonly texte: string;
  /** Chemin absolu d'un SVG statique sous `apps/web/public/installation/`. */
  readonly image: string;
  readonly alt: string;
}

const DOSSIER = '/installation/';

/** Icône de l'app (encart « déjà installée »). */
export const ICONE_APP = `${DOSSIER}pumas-icone.svg`;

/**
 * Contenu des guides (maquette « Pages Installation », écran 07). Le texte
 * est autoporteur : l'illustration est un complément, décrit par son `alt`.
 */
export const ETAPES: Readonly<Record<Os, readonly EtapeInstallation[]>> = {
  android: [
    {
      titre: 'Ouvrez le menu',
      texte: 'Touchez ⋮ en haut à droite de Chrome.',
      image: `${DOSSIER}android-1-menu.svg`,
      alt: 'Page du club ouverte dans Chrome, bouton ⋮ en haut à droite surligné',
    },
    {
      titre: 'Ajoutez à l’écran d’accueil',
      texte:
        'Touchez « Ajouter à l’écran d’accueil » (ou « Installer l’application »).',
      image: `${DOSSIER}android-2-ajouter.svg`,
      alt: 'Menu Chrome ouvert, entrée « Ajouter à l’écran d’accueil » surlignée',
    },
    {
      titre: 'Confirmez',
      texte: 'Touchez « Installer » dans la fenêtre qui s’ouvre.',
      image: `${DOSSIER}android-3-installer.svg`,
      alt: 'Fenêtre de confirmation avec l’icône Pumas, bouton « Installer » surligné',
    },
    {
      titre: 'C’est prêt',
      texte: 'L’icône Pumas apparaît sur votre écran d’accueil.',
      image: `${DOSSIER}android-4-accueil.svg`,
      alt: 'Écran d’accueil Android avec l’icône Pumas surlignée',
    },
  ],
  ios: [
    {
      titre: 'Touchez Partager',
      texte:
        'Le carré avec une flèche vers le haut, dans la barre du bas de Safari.',
      image: `${DOSSIER}ios-1-partager.svg`,
      alt: 'Page du club dans Safari, bouton Partager de la barre du bas surligné',
    },
    {
      titre: 'Sur l’écran d’accueil',
      texte: 'Faites défiler la liste et touchez « Sur l’écran d’accueil ».',
      image: `${DOSSIER}ios-2-ecran-accueil.svg`,
      alt: 'Feuille de partage ouverte, entrée « Sur l’écran d’accueil » surlignée',
    },
    {
      titre: 'Ajoutez',
      texte: 'Touchez « Ajouter » en haut à droite.',
      image: `${DOSSIER}ios-3-ajouter.svg`,
      alt: 'Écran d’ajout avec l’icône Pumas, bouton « Ajouter » en haut à droite surligné',
    },
    {
      titre: 'C’est prêt',
      texte: 'L’icône Pumas apparaît sur votre écran d’accueil.',
      image: `${DOSSIER}ios-4-accueil.svg`,
      alt: 'Écran d’accueil iPhone avec l’icône Pumas surlignée',
    },
  ],
};
