import { LegalDocument } from './legal-content';

export const PRIVACY_POLICY: LegalDocument = {
  heading: 'Politique de confidentialité',
  updatedOn: '31 décembre 2026',
  sections: [
    {
      id: 'responsable',
      title: 'Responsable du traitement',
      blocks: [
        {
          kind: 'paragraph',
          segments: [
            "Le responsable du traitement est l'association Les Pumas Pau Baseball et Softball Club, joignable à ",
            { ref: 'clubEmail' },
            '.',
          ],
        },
        {
          kind: 'paragraph',
          segments: [
            "Cette politique couvre le site vitrine et l'espace club.",
          ],
        },
      ],
    },
    {
      id: 'site-vitrine',
      title: 'Site vitrine',
      blocks: [
        {
          kind: 'paragraph',
          segments: [
            "Le site vitrine ne collecte aucune donnée personnelle. Il n'utilise aucun outil de mesure d'audience et ne dépose aucun cookie lui-même.",
          ],
        },
        {
          kind: 'paragraph',
          segments: [
            "La page Inscription affiche les formulaires d'adhésion du club, fournis par HelloAsso (France). Les informations que vous y saisissez et votre paiement sont traités par HelloAsso, responsable de traitement pour l'adhésion et le paiement, selon sa propre ",
            {
              link: {
                href: 'https://www.helloasso.com/confidentialite',
                label: 'politique de confidentialité',
              },
            },
            " ; le site vitrine n'en reçoit aucune. HelloAsso peut déposer ses propres cookies dans ces formulaires.",
          ],
        },
        {
          kind: 'paragraph',
          segments: [
            "Les photos de la section « Actualités » sont chargées par votre navigateur depuis les serveurs de Meta Platforms (Facebook et Instagram), situés hors de l'Union européenne. Meta reçoit alors votre adresse IP et l'adresse de l'image, rien d'autre ; aucune donnée de l'application ne lui est transmise. Ce chargement repose sur l'intérêt légitime de l'association à informer sur la vie du club.",
          ],
        },
        {
          kind: 'paragraph',
          segments: [
            "L'hébergeur conserve des journaux techniques (adresse IP, date, page demandée) nécessaires à la sécurité du service.",
          ],
        },
      ],
    },
    {
      id: 'donnees-espace-club',
      title: "Données de l'espace club",
      blocks: [
        {
          kind: 'paragraph',
          segments: ["L'espace club traite les données suivantes :"],
        },
        {
          kind: 'list',
          items: [
            'Compte : identité, date de naissance, numéro de licence, adresse e-mail et mot de passe, stocké haché.',
            'Coordonnées : téléphone et adresse postale, facultatifs.',
            "Contacts d'urgence : nom et téléphone de deux personnes au plus, saisis par le membre ou par son parent ; à défaut, le téléphone des parents reliés.",
            'Rôles au sein du club et équipes.',
            "Comptes des enfants mineurs, créés par leur parent, et lien entre le compte d'un enfant et celui de ses parents.",
            'Officiels : diplômes et disponibilités.',
            'Abonnements aux notifications.',
            'Présences aux entraînements et aux matchs : réponse présent ou absent de chaque joueur convoqué, donnée par lui-même ou par son parent, ou saisie par le coach de son équipe.',
            'Présences aux autres évènements du club : réponse présent ou absent de chaque personne invitée, joueur d’une équipe ou titulaire d’un rôle, donnée par elle-même ou par son parent, ou saisie par un coach ou par le bureau.',
            "Notes de frais : nom de la personne à rembourser, de la personne qui dépose la note et de celle qui la marque payée, déplacement, motif en texte libre d'une note du club, dépenses et tickets de caisse joints.",
            "Statistiques de match : lien entre le compte d'un joueur et sa ligne dans l'effectif d'un championnat publié sur le site de la fédération, et copie des chiffres que ce site publie.",
            'Kanban du bureau : tickets (titre et description en texte libre), nom de la personne qui les crée, personnes assignées, commentaires avec leur auteur, et fichiers joints.',
          ],
        },
        {
          kind: 'paragraph',
          segments: [
            "Les statistiques de match proviennent du site de la Fédération française de baseball et softball (ffbs.wbsc.org), qui les publie. L'espace club n'envoie à ce site que ses identifiants de championnat et de joueur, aucune donnée de l'application ; votre navigateur ne le contacte pas, sauf si vous ouvrez un lien vers ce site.",
          ],
        },
        {
          kind: 'paragraph',
          segments: [
            "La page Boutique de l'espace club affiche la boutique en ligne du club, fournie par HelloAsso (France). Votre commande et votre paiement y sont traités par HelloAsso, responsable de traitement pour la commande et le paiement, selon sa propre ",
            {
              link: {
                href: 'https://www.helloasso.com/confidentialite',
                label: 'politique de confidentialité',
              },
            },
            " ; l'espace club n'en reçoit aucune.",
          ],
        },
      ],
    },
    {
      id: 'finalites',
      title: 'Finalités et base légale',
      blocks: [
        {
          kind: 'paragraph',
          segments: [
            "Ces données servent à la gestion de la vie du club. Le traitement repose sur l'exécution de l'adhésion et sur l'intérêt légitime de l'association.",
          ],
        },
        {
          kind: 'paragraph',
          segments: [
            "Le téléphone et les contacts d'urgence servent à joindre un proche en cas de problème à l'entraînement ou en match. L'adresse sert aux dossiers de subvention du club, dont certaines dépendent de la commune des membres.",
          ],
        },
        {
          kind: 'paragraph',
          segments: [
            "Les statistiques de match permettent aux joueurs, à leurs parents et à leurs équipes de suivre leurs performances sans quitter l'espace club.",
          ],
        },
      ],
    },
    {
      id: 'cookies',
      title: 'Cookies',
      blocks: [
        {
          kind: 'paragraph',
          segments: [
            "L'espace club utilise un seul cookie de session, strictement nécessaire à la connexion. Il ne requiert pas de consentement.",
          ],
        },
        {
          kind: 'paragraph',
          segments: [
            "Sur la page Inscription du site vitrine et la page Boutique de l'espace club, HelloAsso peut déposer ses propres cookies dans ses formulaires, régis par sa politique de confidentialité.",
          ],
        },
      ],
    },
    {
      id: 'localisation',
      title: 'Localisation des données',
      blocks: [
        {
          kind: 'paragraph',
          segments: [
            "Les données du site et de l'espace club sont hébergées dans l'Union européenne, avec deux exceptions encadrées :",
          ],
        },
        {
          kind: 'list',
          items: [
            'Notifications push : le contenu transite chiffré par le service du navigateur.',
            "Publications des réseaux sociaux : le relais Meta ne reçoit aucune donnée de l'application ; les photos des publications sont chargées par votre navigateur depuis les serveurs de Meta, qui reçoit votre adresse IP.",
          ],
        },
        {
          kind: 'paragraph',
          segments: [
            "Les formulaires d'inscription et la boutique sont fournis par HelloAsso, établi en France : les informations que vous y saisissez sont traitées dans l'Union européenne.",
          ],
        },
        {
          kind: 'paragraph',
          segments: [
            "Par ailleurs, la messagerie du club est hébergée par Gmail (Google), qui peut transférer et conserver les e-mails adressés au club hors de l'Union européenne, notamment vers les États-Unis ; ces transferts sont encadrés par la décision d'adéquation UE–États-Unis (Data Privacy Framework) et, pour les autres pays, par les clauses contractuelles types de la Commission européenne. Ces e-mails servent uniquement à répondre à votre demande, sur la base de l'intérêt légitime de l'association, ou de l'obligation légale lorsqu'il s'agit d'exercer vos droits. N'y envoyez que les informations nécessaires à votre demande.",
          ],
        },
      ],
    },
    {
      id: 'acces',
      title: 'Accès aux données',
      blocks: [
        {
          kind: 'paragraph',
          segments: [
            "L'accès est cloisonné selon le rôle de chaque membre. Les données des mineurs ne sont jamais publiques.",
          ],
        },
        {
          kind: 'paragraph',
          segments: [
            "Un parent gère le compte de son enfant mineur depuis son propre profil : il corrige son identité, lui ouvre ou lui retire l'accès à l'application et peut supprimer son compte.",
          ],
        },
        {
          kind: 'paragraph',
          segments: [
            "Le téléphone, l'adresse et les contacts d'urgence d'un membre sont lus par lui-même, par ses parents reliés et par le bureau. Les coachs de ses équipes lisent son téléphone, ses contacts d'urgence, son adresse e-mail, son numéro de licence, son âge et ses équipes, jamais son adresse postale, ainsi que le nom, l'adresse e-mail et le téléphone de ses parents quand il est mineur ou n'a pas accès à l'application. Le téléphone d'un parent, contact d'urgence de son enfant, est lu par cet enfant, par l'autre parent et par les coachs de l'enfant.",
          ],
        },
        {
          kind: 'paragraph',
          segments: [
            "Les présences d'un évènement sont lues par les coachs de l'équipe, par les joueurs convoqués et par leurs parents. Elles sont supprimées avec le compte du joueur et avec l'évènement.",
          ],
        },
        {
          kind: 'paragraph',
          segments: [
            'La liste nominative d’un autre évènement est lue par le bureau, par les personnes invitées, à un titre d’équipe ou de rôle, et par les parents des joueurs invités, noms des mineurs compris. Un coach ne lit que les joueurs de ses équipes, sauf s’il est lui-même invité sans coacher aucune des équipes de l’évènement.',
          ],
        },
        {
          kind: 'paragraph',
          segments: [
            "Les notes de frais et leurs tickets sont lus par les coachs de l'équipe concernée et par le bureau ; une note du club, rattachée à aucune équipe, n'est lue que par le coach qui l'a déposée et par le bureau.",
          ],
        },
        {
          kind: 'paragraph',
          segments: [
            "Les statistiques d'un joueur sont lues par lui-même, par ses parents reliés, et par les joueurs, les coachs et les parents des joueurs des équipes où il est rapproché. L'effectif publié sur le site, noms des joueurs sans compte compris, n'est lu que par les coachs de l'équipe et le bureau, pour rapprocher les joueurs.",
          ],
        },
        {
          kind: 'paragraph',
          segments: [
            'Les tickets du Kanban, leurs commentaires et leurs fichiers joints sont lus par le bureau seul.',
          ],
        },
      ],
    },
    {
      id: 'conservation',
      title: 'Durées de conservation',
      blocks: [
        {
          kind: 'paragraph',
          segments: [
            'Durées de conservation : ',
            { placeholder: 'durées par catégorie de données' },
            '.',
          ],
        },
        {
          kind: 'paragraph',
          segments: [
            "Les notes de frais et leurs tickets sont conservés au titre de l'obligation comptable jusqu'à leur suppression par le bureau après archivage, y compris après la suppression du compte des personnes qui y sont nommées.",
          ],
        },
        {
          kind: 'paragraph',
          segments: [
            "Les copies des chiffres lus sur le site de la fédération sont conservées 30 jours au plus ; celle de l'effectif d'un championnat suivi, lue seulement par les coachs de l'équipe et le bureau, comprend les noms et années de naissance de personnes sans compte. Le rapprochement d'un joueur est supprimé avec son compte ou quand le club ne suit plus le championnat ; quand un coach ou le bureau relie une ligne à la main, l'orthographe du site (nom, prénom, année de naissance) est gardée pour l'équipe jusqu'à la suppression du compte ou de l'équipe.",
          ],
        },
        {
          kind: 'paragraph',
          segments: [
            'Les fichiers joints à un ticket du Kanban sont supprimés quand le ticket est resté un mois dans « Terminé ». Les tickets et leurs commentaires sont conservés jusqu’à leur suppression par le bureau, y compris après la suppression du compte de leur auteur, dont le nom n’est alors plus affiché.',
          ],
        },
      ],
    },
    {
      id: 'droits',
      title: 'Vos droits',
      blocks: [
        {
          kind: 'paragraph',
          segments: [
            'Vous pouvez accéder à vos données, les rectifier, les effacer, vous opposer à leur traitement ou en demander la portabilité. Écrivez à ',
            { ref: 'clubEmail' },
            " ; la demande est traitée par le bureau, qui vérifie votre identité en vous répondant à l'adresse e-mail de votre compte de l'espace club ou, à défaut, par un autre moyen proportionné : n'envoyez pas de pièce d'identité par e-mail.",
          ],
        },
      ],
    },
    {
      id: 'reclamation',
      title: 'Réclamation',
      blocks: [
        {
          kind: 'paragraph',
          segments: [
            'Vous pouvez adresser une réclamation à la CNIL (cnil.fr).',
          ],
        },
      ],
    },
  ],
};
