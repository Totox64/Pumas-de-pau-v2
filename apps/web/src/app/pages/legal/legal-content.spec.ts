import { DEFAULT_SITE_DATA } from '../../shared/site-data';
import { LegalDocument, Segment } from './legal-content';
import { LEGAL_NOTICE } from './legal-notice.content';
import { PRIVACY_POLICY } from './privacy-policy.content';

function segments(doc: LegalDocument): Segment[] {
  return doc.sections.flatMap((s) =>
    s.blocks.flatMap((b) => (b.kind === 'paragraph' ? b.segments : [])),
  );
}

function flatText(doc: LegalDocument): string {
  return doc.sections
    .flatMap((s) =>
      s.blocks.flatMap((b) =>
        b.kind === 'list'
          ? b.items
          : b.segments.filter((g) => typeof g === 'string'),
      ),
    )
    .join(' ');
}

function placeholders(doc: LegalDocument): string[] {
  return segments(doc).flatMap((g) =>
    typeof g !== 'string' && 'placeholder' in g ? [g.placeholder] : [],
  );
}

describe('contenus légaux', () => {
  it('les deux documents ont des ids de section uniques et non vides', () => {
    for (const doc of [LEGAL_NOTICE, PRIVACY_POLICY]) {
      const ids = doc.sections.map((s) => s.id);
      expect(ids.every((id) => id.length > 0)).toBe(true);
      expect(new Set(ids).size).toBe(ids.length);
    }
  });

  it('les mentions légales identifient l’association, son siège, son SIREN, son RNA et le directeur de la publication', () => {
    expect(placeholders(LEGAL_NOTICE)).toEqual([]);
    const text = flatText(LEGAL_NOTICE);
    expect(text).toContain('Les Pumas Pau Baseball et Softball Club');
    expect(text).toContain('2 avenue Rhin et Danube, 64000 Pau');
    expect(text).toContain('SIREN : 420 121 832');
    expect(text).toContain('RNA : W643004737');
    expect(text).toContain('Cyril CLAUSURE, président du club');
  });

  it('la politique de confidentialité nomme le responsable ; seules les durées de conservation restent à compléter', () => {
    expect(flatText(PRIVACY_POLICY)).toContain(
      'Les Pumas Pau Baseball et Softball Club',
    );
    expect(placeholders(PRIVACY_POLICY)).toEqual([
      'durées par catégorie de données',
    ]);
  });

  it('la politique de confidentialité couvre les présences aux entraînements et aux matchs', () => {
    const text = flatText(PRIVACY_POLICY);
    expect(text).toContain(
      'Présences aux entraînements et aux matchs : réponse présent ou absent de chaque joueur convoqué, donnée par lui-même ou par son parent, ou saisie par le coach de son équipe.',
    );
    expect(text).toContain(
      "Les présences d'un évènement sont lues par les coachs de l'équipe, par les joueurs convoqués et par leurs parents. Elles sont supprimées avec le compte du joueur et avec l'évènement.",
    );
  });

  it('les deux documents renvoient à l’e-mail du club des données du site, jamais en dur', () => {
    for (const doc of [LEGAL_NOTICE, PRIVACY_POLICY]) {
      expect(segments(doc)).toContainEqual({ ref: 'clubEmail' });
      expect(placeholders(doc)).not.toContain('e-mail du club');
    }
  });

  it('la localisation annonce deux exceptions encadrées et en liste exactement deux', () => {
    const localisation = PRIVACY_POLICY.sections.find(
      (s) => s.id === 'localisation',
    );
    expect(localisation).toBeDefined();
    const lists = localisation?.blocks.filter((b) => b.kind === 'list') ?? [];
    const text = flatText({ ...PRIVACY_POLICY, sections: [localisation!] });
    expect(text).toContain('deux exceptions encadrées');
    expect(text).toContain(
      "Les données du site et de l'espace club sont hébergées dans l'Union européenne",
    );
    expect(lists.map((l) => l.items.length)).toEqual([2]);
  });

  it('le site vitrine déclare le chargement des photos depuis Meta, hors UE, avec l’adresse IP et la base légale', () => {
    const vitrine = PRIVACY_POLICY.sections.find(
      (s) => s.id === 'site-vitrine',
    );
    const text = flatText({ ...PRIVACY_POLICY, sections: [vitrine!] });
    expect(text).toContain('Meta Platforms');
    expect(text).toContain("hors de l'Union européenne");
    expect(text).toContain('adresse IP');
    expect(text).toContain('intérêt légitime');
  });

  it('l’exception Meta de la localisation couvre les images chargées par le visiteur', () => {
    const localisation = PRIVACY_POLICY.sections.find(
      (s) => s.id === 'localisation',
    );
    const list = localisation?.blocks.find((b) => b.kind === 'list');
    expect(list?.items).toHaveLength(2);
    expect(list?.items[1]).toContain('photos');
    expect(list?.items[1]).toContain('navigateur');
  });

  it('la date de mise à jour de la politique est le 31 décembre 2026', () => {
    expect(PRIVACY_POLICY.updatedOn).toBe('31 décembre 2026');
  });

  it('la politique de confidentialité couvre le Kanban du bureau', () => {
    const section = (id: string) =>
      flatText({
        ...PRIVACY_POLICY,
        sections: [PRIVACY_POLICY.sections.find((s) => s.id === id)!],
      });
    expect(section('donnees-espace-club')).toContain(
      'Kanban du bureau : tickets (titre et description en texte libre), nom de la personne qui les crée, personnes assignées, commentaires avec leur auteur, et fichiers joints.',
    );
    expect(section('acces')).toContain(
      'Les tickets du Kanban, leurs commentaires et leurs fichiers joints sont lus par le bureau seul.',
    );
    expect(section('conservation')).toContain(
      'Les fichiers joints à un ticket du Kanban sont supprimés quand le ticket est resté un mois dans « Terminé ». Les tickets et leurs commentaires sont conservés jusqu’à leur suppression par le bureau, y compris après la suppression du compte de leur auteur, dont le nom n’est alors plus affiché.',
    );
  });

  it('la politique de confidentialité couvre les statistiques lues sur le site de la fédération', () => {
    const section = (id: string) =>
      flatText({
        ...PRIVACY_POLICY,
        sections: [PRIVACY_POLICY.sections.find((s) => s.id === id)!],
      });
    expect(section('donnees-espace-club')).toContain(
      "Statistiques de match : lien entre le compte d'un joueur et sa ligne dans l'effectif d'un championnat publié sur le site de la fédération, et copie des chiffres que ce site publie.",
    );
    expect(section('donnees-espace-club')).toContain(
      "Les statistiques de match proviennent du site de la Fédération française de baseball et softball (ffbs.wbsc.org), qui les publie. L'espace club n'envoie à ce site que ses identifiants de championnat et de joueur, aucune donnée de l'application ; votre navigateur ne le contacte pas, sauf si vous ouvrez un lien vers ce site.",
    );
    expect(section('acces')).toContain(
      "Les statistiques d'un joueur sont lues par lui-même, par ses parents reliés, et par les joueurs, les coachs et les parents des joueurs des équipes où il est rapproché. L'effectif publié sur le site, noms des joueurs sans compte compris, n'est lu que par les coachs de l'équipe et le bureau, pour rapprocher les joueurs.",
    );
    expect(section('conservation')).toContain(
      "Les copies des chiffres lus sur le site de la fédération sont conservées 30 jours au plus ; celle de l'effectif d'un championnat suivi, lue seulement par les coachs de l'équipe et le bureau, comprend les noms et années de naissance de personnes sans compte. Le rapprochement d'un joueur est supprimé avec son compte ou quand le club ne suit plus le championnat ; quand un coach ou le bureau relie une ligne à la main, l'orthographe du site (nom, prénom, année de naissance) est gardée pour l'équipe jusqu'à la suppression du compte ou de l'équipe.",
    );
  });

  it('la liste des données de l’espace club couvre les coordonnées et les contacts d’urgence', () => {
    const club = PRIVACY_POLICY.sections.find(
      (s) => s.id === 'donnees-espace-club',
    );
    const list = club?.blocks.find((b) => b.kind === 'list');
    expect(list?.items).toContain(
      'Compte : identité, date de naissance, numéro de licence, adresse e-mail et mot de passe, stocké haché.',
    );
    expect(list?.items).toContain(
      'Coordonnées : téléphone et adresse postale, facultatifs.',
    );
    expect(list?.items).toContain(
      "Contacts d'urgence : nom et téléphone de deux personnes au plus, saisis par le membre ou par son parent ; à défaut, le téléphone des parents reliés.",
    );
  });

  it('la section finalités explique l’usage du téléphone, des contacts et de l’adresse', () => {
    const finalites = PRIVACY_POLICY.sections.find((s) => s.id === 'finalites');
    const text = flatText({ ...PRIVACY_POLICY, sections: [finalites!] });
    expect(text).toContain(
      "Le téléphone et les contacts d'urgence servent à joindre un proche en cas de problème à l'entraînement ou en match. L'adresse sert aux dossiers de subvention du club, dont certaines dépendent de la commune des membres.",
    );
  });

  it('la section accès précise qui lit les coordonnées et les contacts d’urgence', () => {
    const acces = PRIVACY_POLICY.sections.find((s) => s.id === 'acces');
    const text = flatText({ ...PRIVACY_POLICY, sections: [acces!] });
    expect(text).toContain(
      "Le téléphone, l'adresse et les contacts d'urgence d'un membre sont lus par lui-même, par ses parents reliés et par le bureau. Les coachs de ses équipes lisent son téléphone, ses contacts d'urgence, son adresse e-mail, son numéro de licence, son âge et ses équipes, jamais son adresse postale, ainsi que le nom, l'adresse e-mail et le téléphone de ses parents quand il est mineur ou n'a pas accès à l'application. Le téléphone d'un parent, contact d'urgence de son enfant, est lu par cet enfant, par l'autre parent et par les coachs de l'enfant.",
    );
  });

  it('la liste des données de l’espace club couvre les notes de frais', () => {
    const club = PRIVACY_POLICY.sections.find(
      (s) => s.id === 'donnees-espace-club',
    );
    const list = club?.blocks.find((b) => b.kind === 'list');
    expect(list?.items).toContain(
      "Notes de frais : nom de la personne à rembourser, de la personne qui dépose la note et de celle qui la marque payée, déplacement, motif en texte libre d'une note du club, dépenses et tickets de caisse joints.",
    );
  });

  it('la section accès précise qui lit les notes de frais et leurs tickets', () => {
    const acces = PRIVACY_POLICY.sections.find((s) => s.id === 'acces');
    const text = flatText({ ...PRIVACY_POLICY, sections: [acces!] });
    expect(text).toContain(
      "Les notes de frais et leurs tickets sont lus par les coachs de l'équipe concernée et par le bureau ; une note du club, rattachée à aucune équipe, n'est lue que par le coach qui l'a déposée et par le bureau.",
    );
  });

  it('la section conservation annonce la conservation comptable des notes de frais', () => {
    const conservation = PRIVACY_POLICY.sections.find(
      (s) => s.id === 'conservation',
    );
    const text = flatText({ ...PRIVACY_POLICY, sections: [conservation!] });
    expect(text).toContain(
      "Les notes de frais et leurs tickets sont conservés au titre de l'obligation comptable jusqu'à leur suppression par le bureau après archivage, y compris après la suppression du compte des personnes qui y sont nommées.",
    );
  });

  it('le site vitrine déclare les seuls formulaires d’inscription HelloAsso, sans boutique', () => {
    const vitrine = PRIVACY_POLICY.sections.find(
      (s) => s.id === 'site-vitrine',
    );
    const text = flatText({ ...PRIVACY_POLICY, sections: [vitrine!] });
    expect(text).toContain('La page Inscription');
    expect(text).toContain('HelloAsso (France)');
    expect(text).toContain('responsable de traitement');
    expect(text).toContain("le site vitrine n'en reçoit aucune");
    expect(text).toContain('cookies');
    expect(text).not.toContain('Boutique');
    expect(text).not.toContain('boutique');
    expect(
      segments({ ...PRIVACY_POLICY, sections: [vitrine!] }),
    ).toContainEqual({
      link: {
        href: 'https://www.helloasso.com/confidentialite',
        label: 'politique de confidentialité',
      },
    });
  });

  it('l’espace club déclare sa boutique HelloAsso : responsable de traitement, politique, rien reçu', () => {
    const club = PRIVACY_POLICY.sections.find(
      (s) => s.id === 'donnees-espace-club',
    );
    const text = flatText({ ...PRIVACY_POLICY, sections: [club!] });
    expect(text).toContain("La page Boutique de l'espace club");
    expect(text).toContain('HelloAsso (France)');
    expect(text).toContain('responsable de traitement');
    expect(text).toContain('la commande et le paiement');
    expect(text).toContain("l'espace club n'en reçoit aucune");
    expect(segments({ ...PRIVACY_POLICY, sections: [club!] })).toContainEqual({
      link: {
        href: 'https://www.helloasso.com/confidentialite',
        label: 'politique de confidentialité',
      },
    });
  });

  it('la section cookies mentionne HelloAsso pour Inscription (vitrine) et Boutique (espace club)', () => {
    const cookies = PRIVACY_POLICY.sections.find((s) => s.id === 'cookies');
    const text = flatText({ ...PRIVACY_POLICY, sections: [cookies!] });
    expect(text).toContain('HelloAsso');
    expect(text).toContain(
      "la page Inscription du site vitrine et la page Boutique de l'espace club",
    );
  });

  it.each(['site-vitrine', 'donnees-espace-club'])(
    'les mentions HelloAsso ne sont pas dupliquées dans la section %s',
    (id) => {
      const section = PRIVACY_POLICY.sections.find((s) => s.id === id);
      const helloAssoParagraphs =
        section?.blocks.filter(
          (b) =>
            b.kind === 'paragraph' &&
            b.segments.some(
              (g) => typeof g === 'string' && g.includes('HelloAsso'),
            ),
        ) ?? [];
      expect(helloAssoParagraphs).toHaveLength(1);
    },
  );

  it('la messagerie du club est déclarée à part : Gmail hors UE, transferts sous DPF ou clauses contractuelles types, base légale déclarée', () => {
    const text = flatText(PRIVACY_POLICY);
    expect(text).toContain('Gmail (Google)');
    expect(text).toContain("hors de l'Union européenne");
    expect(text).toContain('notamment vers les États-Unis');
    expect(text).toContain('Data Privacy Framework');
    expect(text).toContain('servent uniquement à répondre à votre demande');
    expect(text).toContain('clauses contractuelles types');
    expect(text).toContain(
      "l'obligation légale lorsqu'il s'agit d'exercer vos droits",
    );
    // The Gmail statement must stay true for the club address it describes.
    expect(DEFAULT_SITE_DATA.email).toMatch(/@gmail\.com$/);
  });

  it('l’identité se vérifie par l’adresse du compte, sans pièce d’identité envoyée par e-mail', () => {
    const text = flatText(PRIVACY_POLICY);
    expect(text).toContain("n'envoyez pas de pièce d'identité par e-mail");
    expect(text).toContain(
      "en vous répondant à l'adresse e-mail de votre compte",
    );
    expect(text).toContain('par un autre moyen proportionné');
  });

  it('la politique de confidentialité couvre vitrine et espace club et renvoie à la CNIL', () => {
    const text = flatText(PRIVACY_POLICY);
    expect(text).toContain('espace club');
    expect(text).toContain('CNIL');
  });

  it('le formulaire HelloAsso de la page Inscription est déclaré : sous-traitant tiers, cookies propres, traitement dans l’UE', () => {
    const section = (id: string) =>
      PRIVACY_POLICY.sections.find((s) => s.id === id)!;
    const text = (id: string) =>
      flatText({ ...PRIVACY_POLICY, sections: [section(id)] });
    expect(text('site-vitrine')).toContain('HelloAsso');
    expect(text('site-vitrine')).toContain('responsable de traitement');
    expect(text('cookies')).toContain('HelloAsso');
    expect(text('localisation')).toContain('HelloAsso');
    expect(text('localisation')).toContain("dans l'Union européenne");
    const vitrineSegments = segments({
      ...PRIVACY_POLICY,
      sections: [section('site-vitrine')],
    });
    expect(vitrineSegments).toContainEqual({
      link: {
        href: 'https://www.helloasso.com/confidentialite',
        label: 'politique de confidentialité',
      },
    });
    expect(flatText(PRIVACY_POLICY)).not.toContain(
      "Il ne dépose aucun cookie et n'utilise aucun outil de mesure d'audience.",
    );
  });
});
