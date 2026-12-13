import type { Os } from '../../core/pwa/installation-guide';
import type { IosGuideVariant } from '../../core/pwa/ios-guide-variant';

export interface InstallationStep {
  readonly title: string;
  readonly text: string;
  /** Absolute path of a static SVG under `apps/club/public/installation/`. */
  readonly image: string;
  readonly alt: string;
}

const FOLDER = '/installation/';

/**
 * Sentence ending step 1 for Safari 26 and 27: covers the "Bottom" and "Top"
 * tab layouts, where the Share button stays visible in the bar.
 */
const SHARE_ALREADY_VISIBLE =
  'Si le carré avec une flèche vers le haut est déjà visible dans la barre, touchez-le directement.';

/** iOS steps 2 to 4, identical for every Safari version. */
const IOS_FOLLOWING_STEPS: readonly InstallationStep[] = [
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
];

/**
 * Guide content (mock-ups "Pages Installation", screen 07, and "Pages
 * Installation iPhone Safari"). The text is self-sufficient: the illustration
 * is a complement, described by its `alt`. On iOS only step 1 depends on the
 * Safari version (`IosGuideVariant`, DT-037).
 */
export const STEPS: {
  readonly android: readonly InstallationStep[];
  readonly ios: Readonly<Record<IosGuideVariant, readonly InstallationStep[]>>;
} = {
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
  ios: {
    '27': [
      {
        title: 'Touchez Partager',
        text: `Dans la barre d’adresse, en bas de Safari, touchez l’icône à gauche du nom du site, puis « Partager ». ${SHARE_ALREADY_VISIBLE}`,
        image: `${FOLDER}ios-1-safari-27.svg`,
        alt: 'Page du club dans Safari, bouton Menu de la page dans la barre d’adresse surligné',
      },
      ...IOS_FOLLOWING_STEPS,
    ],
    '26': [
      {
        title: 'Touchez Partager',
        text: `Touchez ⋯ dans la barre du bas de Safari, puis « Partager ». ${SHARE_ALREADY_VISIBLE}`,
        image: `${FOLDER}ios-1-safari-26.svg`,
        alt: 'Page du club dans Safari, bouton ⋯ de la barre du bas surligné',
      },
      ...IOS_FOLLOWING_STEPS,
    ],
    '18': [
      {
        title: 'Touchez Partager',
        text: 'Le carré avec une flèche vers le haut, dans la barre du bas de Safari.',
        image: `${FOLDER}ios-1-partager.svg`,
        alt: 'Page du club dans Safari, bouton Partager de la barre du bas surligné',
      },
      ...IOS_FOLLOWING_STEPS,
    ],
  },
};

/** Steps of the guide for `os`; `variant` only applies to iOS. */
export function stepsFor(
  os: Os,
  variant: IosGuideVariant,
): readonly InstallationStep[] {
  return os === 'ios' ? STEPS.ios[variant] : STEPS.android;
}
