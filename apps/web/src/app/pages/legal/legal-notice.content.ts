import { LegalDocument } from './legal-content';

export const LEGAL_NOTICE: LegalDocument = {
  heading: 'Mentions légales',
  updatedOn: '26 octobre 2026',
  sections: [
    {
      id: 'editeur',
      title: 'Éditeur du site',
      blocks: [
        {
          kind: 'paragraph',
          segments: [
            "Le site pumasdepau.com est édité par l'association Les Pumas Pau Baseball et Softball Club, association loi 1901 dont le siège est situé 2 avenue Rhin et Danube, 64000 Pau.",
          ],
        },
        {
          kind: 'paragraph',
          segments: ['SIREN : 420 121 832 · RNA : W643004737.'],
        },
        {
          kind: 'paragraph',
          segments: ['Contact : ', { ref: 'clubEmail' }, '.'],
        },
      ],
    },
    {
      id: 'directeur-publication',
      title: 'Directeur de la publication',
      blocks: [
        {
          kind: 'paragraph',
          segments: [
            'Le directeur de la publication est Thomas ARAGUES, responsable des outils numériques.',
          ],
        },
      ],
    },
    {
      id: 'hebergement',
      title: 'Hébergement',
      blocks: [
        {
          kind: 'paragraph',
          segments: [
            'Le site est hébergé par Cloudflare, Inc., 101 Townsend Street, San Francisco, CA 94107, États-Unis. Téléphone : +1 650 319 8930.',
          ],
        },
      ],
    },
    {
      id: 'propriete-intellectuelle',
      title: 'Propriété intellectuelle et crédits',
      blocks: [
        {
          kind: 'paragraph',
          segments: [
            "Le nom et le logo des Pumas de Pau appartiennent à l'association. Les logos des partenaires, de la Fédération française de baseball et softball et de la Ligue Nouvelle-Aquitaine sont la propriété de leurs titulaires respectifs.",
          ],
        },
      ],
    },
  ],
};
