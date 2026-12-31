import {
  EMPTY_REQUIREMENT,
  DIPLOMA_CODES,
  REQUIREMENT_LEVEL_CODES,
  REQUIREMENT_MAX_LEVEL,
  computeStaffing,
  diplomaByCode,
  eligiblePosts,
  heldLevel,
  heldLevels,
  isDiplomaCode,
  isEligible,
  levelsForPost,
  parseLockRequest,
  parseRequirement,
  parseResponse,
  requiresOfficials,
  sameRequirement,
} from './officials';

const REQ = {
  arbitre: { count: 2, minLevel: 1 },
  scoreur: { count: 1, minLevel: 1 },
} as const;
const counts = (a: [number, number], s: [number, number]) => ({
  arbitre: { present: a[0], retained: a[1] },
  scoreur: { present: s[0], retained: s[1] },
});

describe('diplômes codés', () => {
  it('liste les quatorze diplômes FFBS dans l’ordre du contrat, avec poste, niveau et filière', () => {
    expect(DIPLOMA_CODES).toEqual([
      'UC_REGLE',
      'AJ',
      'AF1',
      'AF2_B',
      'AF2_S',
      'AF3_B',
      'AF3_S',
      'AI',
      'SF1',
      'SF2',
      'OS',
      'DFA',
      'EF1',
      'CQP',
    ]);
    expect(diplomaByCode('AJ')).toMatchObject({
      post: 'arbitre',
      level: 1,
      track: 'umpire',
      short: 'AJ',
    });
    expect(diplomaByCode('AF2_S')).toMatchObject({
      post: 'arbitre',
      level: 2,
      short: 'AF2 S',
    });
    expect(diplomaByCode('AI')).toMatchObject({ post: 'arbitre', level: 4 });
    expect(diplomaByCode('UC_REGLE')).toMatchObject({
      post: null,
      level: null,
      short: 'UC Règles',
      track: 'core',
    });
    expect(diplomaByCode('OS')).toMatchObject({ post: null, track: 'scorer' });
    expect(diplomaByCode('DFA')).toMatchObject({
      post: null,
      track: 'coaching',
      label: 'Diplôme fédéral d’animateur',
    });
    expect(isDiplomaCode('SF1')).toBe(true);
    expect(isDiplomaCode('AF2')).toBe(false);
  });

  it('les niveaux de besoin restent 1 et 2, libellés AF1/AF2 et SF1/SF2 ; un AF3 couvre un besoin arbitre 2', () => {
    expect(REQUIREMENT_MAX_LEVEL).toBe(2);
    expect(REQUIREMENT_LEVEL_CODES).toEqual({
      arbitre: ['AF1', 'AF2'],
      scoreur: ['SF1', 'SF2'],
    });
    expect(levelsForPost('arbitre')).toEqual([1, 2]);
    expect(levelsForPost('scoreur')).toEqual([1, 2]);
    expect(heldLevel(['AF3_B'], 'arbitre')).toBe(3);
    expect(isEligible(['AI'], 'arbitre', 2)).toBe(true);
    expect(
      parseRequirement({
        arbitre: { count: 1, minLevel: 3 },
        scoreur: { count: 0, minLevel: null },
      }),
    ).toBeNull();
  });

  it('heldLevel : niveau max détenu par poste ; UC Règle ne compte pas', () => {
    expect(heldLevel(['AF1', 'AF2_B', 'UC_REGLE'], 'arbitre')).toBe(2);
    expect(heldLevel(['AF1', 'SF1'], 'scoreur')).toBe(1);
    expect(heldLevel(['UC_REGLE'], 'arbitre')).toBeNull();
    expect(heldLevels(['AF1', 'SF2'])).toEqual({ arbitre: 1, scoreur: 2 });
    expect(heldLevels([])).toEqual({ arbitre: null, scoreur: null });
  });

  it('isEligible : hiérarchie dans le poste, jamais entre postes', () => {
    expect(isEligible(['AF2_B'], 'arbitre', 1)).toBe(true);
    expect(isEligible(['AF1'], 'arbitre', 2)).toBe(false);
    expect(isEligible(['AF2_B'], 'scoreur', 1)).toBe(false);
    expect(isEligible([], 'scoreur', 1)).toBe(false);
  });

  it('eligiblePosts : postes à besoin > 0 dont le niveau détenu suffit', () => {
    expect(
      eligiblePosts(
        { arbitre: 1, scoreur: 2 },
        {
          arbitre: { count: 2, minLevel: 2 },
          scoreur: { count: 1, minLevel: 1 },
        },
      ),
    ).toEqual(['scoreur']);
    expect(eligiblePosts({ arbitre: 2, scoreur: 2 }, REQ)).toEqual([
      'arbitre',
      'scoreur',
    ]);
    expect(
      eligiblePosts({ arbitre: 2, scoreur: 2 }, EMPTY_REQUIREMENT),
    ).toEqual([]);
  });
});

describe('parseRequirement / sameRequirement', () => {
  it('accepte deux lignes valides', () => {
    expect(
      parseRequirement({
        arbitre: { count: 2, minLevel: 1 },
        scoreur: { count: 0, minLevel: null },
      }),
    ).toEqual({
      arbitre: { count: 2, minLevel: 1 },
      scoreur: { count: 0, minLevel: null },
    });
  });

  it('rejette : 0 avec niveau, > 0 sans niveau, niveau inconnu, hors bornes, non entier, poste manquant, non objet', () => {
    const s0 = { count: 0, minLevel: null };
    expect(
      parseRequirement({ arbitre: { count: 0, minLevel: 1 }, scoreur: s0 }),
    ).toBeNull();
    expect(
      parseRequirement({ arbitre: { count: 1, minLevel: null }, scoreur: s0 }),
    ).toBeNull();
    expect(
      parseRequirement({ arbitre: { count: 1, minLevel: 3 }, scoreur: s0 }),
    ).toBeNull();
    expect(
      parseRequirement({ arbitre: { count: 11, minLevel: 1 }, scoreur: s0 }),
    ).toBeNull();
    expect(
      parseRequirement({ arbitre: { count: -1, minLevel: null }, scoreur: s0 }),
    ).toBeNull();
    expect(
      parseRequirement({ arbitre: { count: 1.5, minLevel: 1 }, scoreur: s0 }),
    ).toBeNull();
    expect(parseRequirement({ arbitre: { count: 1, minLevel: 1 } })).toBeNull();
    expect(parseRequirement(null)).toBeNull();
    expect(parseRequirement('x')).toBeNull();
  });

  it('sameRequirement compare valeur par valeur', () => {
    expect(
      sameRequirement(REQ, {
        arbitre: { count: 2, minLevel: 1 },
        scoreur: { count: 1, minLevel: 1 },
      }),
    ).toBe(true);
    expect(
      sameRequirement(REQ, { ...REQ, scoreur: { count: 1, minLevel: 2 } }),
    ).toBe(false);
    expect(sameRequirement(EMPTY_REQUIREMENT, EMPTY_REQUIREMENT)).toBe(true);
  });
});

describe('requiresOfficials', () => {
  it('requiresOfficials : faux pour 0 × 0, vrai dès qu’un poste demande quelqu’un', () => {
    expect(requiresOfficials(EMPTY_REQUIREMENT)).toBe(false);
    expect(
      requiresOfficials({
        arbitre: { count: 1, minLevel: 1 },
        scoreur: { count: 0, minLevel: null },
      }),
    ).toBe(true);
    expect(
      requiresOfficials({
        arbitre: { count: 0, minLevel: null },
        scoreur: { count: 1, minLevel: 1 },
      }),
    ).toBe(true);
  });
});

describe('computeStaffing', () => {
  it('none sans besoin, quel que soit le reste', () => {
    expect(
      computeStaffing(EMPTY_REQUIREMENT, counts([3, 0], [0, 0]), false),
    ).toBe('none');
  });
  it('non verrouillé : compare les présents au besoin, poste par poste', () => {
    expect(computeStaffing(REQ, counts([1, 0], [1, 0]), false)).toBe(
      'insufficient',
    );
    expect(computeStaffing(REQ, counts([2, 0], [0, 0]), false)).toBe(
      'insufficient',
    );
    expect(computeStaffing(REQ, counts([3, 0], [1, 0]), false)).toBe(
      'complete',
    );
  });
  it('verrouillé : compare les retenus au besoin', () => {
    expect(computeStaffing(REQ, counts([3, 1], [1, 1]), true)).toBe(
      'insufficient',
    );
    expect(computeStaffing(REQ, counts([3, 2], [1, 1]), true)).toBe('complete');
  });
});

describe('parseResponse / parseLockRequest', () => {
  it('present exige un poste valide ; absent n’en porte pas', () => {
    expect(parseResponse({ response: 'present', post: 'arbitre' })).toEqual({
      response: 'present',
      post: 'arbitre',
    });
    expect(parseResponse({ response: 'present' })).toBeNull();
    expect(parseResponse({ response: 'present', post: 'coach' })).toBeNull();
    expect(parseResponse({ response: 'absent' })).toEqual({
      response: 'absent',
    });
    expect(parseResponse({ response: 'absent', post: 'arbitre' })).toEqual({
      response: 'absent',
    });
    expect(parseResponse({ response: 'peut-etre' })).toBeNull();
    expect(parseResponse(null)).toBeNull();
  });

  it('verrou : listes d’ids par poste, dédoublonnées, les deux postes requis', () => {
    expect(
      parseLockRequest({ retained: { arbitre: ['u1', 'u1'], scoreur: [] } }),
    ).toEqual({ retained: { arbitre: ['u1'], scoreur: [] } });
    expect(parseLockRequest({ retained: { arbitre: ['u1'] } })).toBeNull();
    expect(
      parseLockRequest({ retained: { arbitre: [1], scoreur: [] } }),
    ).toBeNull();
    expect(
      parseLockRequest({ retained: { arbitre: [''], scoreur: [] } }),
    ).toBeNull();
    expect(parseLockRequest({})).toBeNull();
  });

  it('verrou : une même personne sur deux postes est refusée', () => {
    expect(
      parseLockRequest({ retained: { arbitre: ['u1'], scoreur: ['u1'] } }),
    ).toBeNull();
  });
});
