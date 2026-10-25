import type { Os } from '../../core/pwa/installation-guide';

export interface InstallationStep {
  readonly title: string;
  readonly text: string;
  /** Absolute path of a static SVG under `apps/club/public/installation/`. */
  readonly image: string;
  readonly alt: string;
}

const FOLDER = '/installation/';

/**
 * Guide content (mock-up "Pages Installation", screen 07). The text is
 * self-sufficient: the illustration is a complement, described by its `alt`.
 */
export const STEPS: Readonly<Record<Os, readonly InstallationStep[]>> = {
  android: [
    {
      title: 'Ouvrez le menu',
      text: 'Touchez ⋮ en haut à droite de Chrome.',
      image: `${FOLDER}android-1-menu.svg`,
      alt: 'Page du club ouverte dans Chrome, bouton ⋮ en haut à droite surligné',
    },
    {
      title: 'Ajoutez à l’écran d’accueil',
      text: 'Touchez « Ajouter à l’écran d’accueil » (ou « Installer l’application »).',
      image: `${FOLDER}android-2-ajouter.svg`,
      alt: 'Menu Chrome ouvert, entrée « Ajouter à l’écran d’accueil » surlignée',
    },
    {
      title: 'Confirmez',
      text: 'Touchez « Installer » dans la fenêtre qui s’ouvre.',
      image: `${FOLDER}android-3-installer.svg`,
      alt: 'Fenêtre de confirmation avec l’icône Pumas, bouton « Installer » surligné',
    },
    {
      title: 'C’est prêt',
      text: 'L’icône Pumas apparaît sur votre écran d’accueil.',
      image: `${FOLDER}android-4-accueil.svg`,
      alt: 'Écran d’accueil Android avec l’icône Pumas surlignée',
    },
  ],
  ios: [
    {
      title: 'Touchez Partager',
      text: 'Le carré avec une flèche vers le haut, dans la barre du bas de Safari.',
      image: `${FOLDER}ios-1-partager.svg`,
      alt: 'Page du club dans Safari, bouton Partager de la barre du bas surligné',
    },
    {
      title: 'Sur l’écran d’accueil',
      text: 'Faites défiler la liste et touchez « Sur l’écran d’accueil ».',
      image: `${FOLDER}ios-2-ecran-accueil.svg`,
      alt: 'Feuille de partage ouverte, entrée « Sur l’écran d’accueil » surlignée',
    },
    {
      title: 'Ajoutez',
      text: 'Touchez « Ajouter » en haut à droite.',
      image: `${FOLDER}ios-3-ajouter.svg`,
      alt: 'Écran d’ajout avec l’icône Pumas, bouton « Ajouter » en haut à droite surligné',
    },
    {
      title: 'C’est prêt',
      text: 'L’icône Pumas apparaît sur votre écran d’accueil.',
      image: `${FOLDER}ios-4-accueil.svg`,
      alt: 'Écran d’accueil iPhone avec l’icône Pumas surlignée',
    },
  ],
};
