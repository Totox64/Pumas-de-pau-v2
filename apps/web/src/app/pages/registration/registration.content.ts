import { ContentSection } from '../../shared/content/content-model';

// The club's own text for the registration page.
export const REGISTRATION_SECTIONS: readonly ContentSection[] = [
  {
    id: 'avant',
    title: 'Avant de vous inscrire',
    blocks: [
      {
        kind: 'paragraph',
        segments: [
          'Inscription en ligne uniquement, aucune licence en version papier. Pièces à préparer :',
        ],
      },
      {
        kind: 'list',
        items: [
          "Photo d'identité récente",
          'RIB',
          'Charte du club signée',
          'Attestation de santé, ou certificat médical de moins de 6 mois si une réponse au questionnaire est positive',
          "Première inscription dès 16 ans : pièce d'identité",
        ],
      },
      {
        kind: 'paragraph',
        segments: [
          "Réduction de 20 € dès la deuxième adhésion d'une même famille (code à demander au club). Pass'Sport accepté.",
        ],
      },
    ],
  },
  {
    id: 'apres',
    title: 'Après le paiement',
    blocks: [
      {
        kind: 'paragraph',
        segments: [
          'Le chèque de caution du maillot est à remettre à votre coach lors du premier entraînement.',
        ],
      },
      {
        kind: 'paragraph',
        segments: [
          "Le maillot, le casque, la batte et la tenue de catch sont fournis par le club. La casquette, le gant, le pantalon, la ceinture et les crampons sont personnels : attendez la rentrée avant d'acheter, les entraîneurs vous conseilleront.",
        ],
      },
    ],
  },
  {
    id: 'question',
    title: 'Une question ?',
    blocks: [
      {
        kind: 'paragraph',
        segments: ['Écrivez-nous à ', { ref: 'clubEmail' }],
      },
    ],
  },
];
