import { LegalDocument } from './legal-content';

export const MENTIONS_LEGALES: LegalDocument = {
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
            "Le site pumasdepau.com est édité par l'association ",
            { placeholder: 'nom officiel' },
            ', association loi 1901 dont le siège est situé ',
            { placeholder: 'adresse du siège' },
            '.',
          ],
        },
        {
          kind: 'paragraph',
          segments: ['Numéro RNA ou SIREN : ', { placeholder: 'numéro' }, '.'],
        },
        {
          kind: 'paragraph',
          segments: ['Contact : ', { placeholder: 'e-mail du club' }, '.'],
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
            'Le directeur de la publication est ',
            { placeholder: 'nom et qualité' },
            '.',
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
