import {
  DEFAULT_VALIDITY_YEARS,
  VALIDITY_YEARS_MAX,
  addYears,
  diplomaValidity,
  effectiveDiplomaCodes,
  parseHeldDiplomas,
  parseValidityYears,
  referenceYear,
  validObtainedDate,
} from './diploma-validity';

describe('diploma-validity', () => {
  it('addYears : même jour et mois ; 29 février → 28 février', () => {
    expect(addYears('2023-09-03', 2)).toBe('2025-09-03');
    expect(addYears('2024-02-29', 1)).toBe('2025-02-28');
    expect(addYears('2024-02-29', 4)).toBe('2028-02-29');
  });

  it('addYears : ne lève jamais et ne produit jamais une année étendue', () => {
    expect(addYears('2020-01-01', VALIDITY_YEARS_MAX)).toBe('2119-01-01');
    expect(addYears('2020-01-01', 8000)).toBe('9999-12-31');
    expect(() => addYears('2020-01-01', 300000)).not.toThrow();
    expect(addYears('2020-01-01', 300000)).toBe('9999-12-31');
    expect(addYears('2020-01-01', Number.MAX_SAFE_INTEGER)).toBe('9999-12-31');
  });

  it('diplomaValidity : sans durée valide ; valide jusqu’au jour d’échéance inclus ; non valide après ; date manquante', () => {
    expect(diplomaValidity('2019-04-12', null, '2026-10-16')).toEqual({
      validity: 'valid',
      expiresAt: null,
    });
    expect(diplomaValidity('2024-10-16', 2, '2026-10-16')).toEqual({
      validity: 'valid',
      expiresAt: '2026-10-16',
    });
    expect(diplomaValidity('2024-10-15', 2, '2026-10-16')).toEqual({
      validity: 'invalid',
      expiresAt: '2026-10-15',
    });
    expect(diplomaValidity(null, 2, '2026-10-16')).toEqual({
      validity: 'missing-date',
      expiresAt: null,
    });
    expect(diplomaValidity(null, null, '2026-10-16')).toEqual({
      validity: 'valid',
      expiresAt: null,
    });
  });

  it('referenceYear : année civile précédente', () => {
    expect(referenceYear('2026-10-16')).toBe(2025);
    expect(referenceYear('2027-01-01')).toBe(2026);
  });

  it('effectiveDiplomaCodes : retire les non valides, garde les dates manquantes, ordre du contrat', () => {
    const held = [
      { code: 'SF1', obtainedAt: null },
      { code: 'AF1', obtainedAt: '2020-01-01' },
      { code: 'UC_REGLE', obtainedAt: '2023-09-03' },
    ] as const;
    const years = { ...DEFAULT_VALIDITY_YEARS, AF1: 10, SF1: 3 };
    expect(effectiveDiplomaCodes(held, years, '2026-10-16')).toEqual([
      'AF1',
      'SF1',
    ]);
  });

  it('validObtainedDate : ISO strict, réelle, pas dans le futur', () => {
    expect(validObtainedDate('2026-10-16', '2026-10-16')).toBe('2026-10-16');
    expect(validObtainedDate('2026-10-17', '2026-10-16')).toBeNull();
    expect(validObtainedDate('2025-02-30', '2026-10-16')).toBeNull();
    expect(validObtainedDate('16/10/2026', '2026-10-16')).toBeNull();
  });

  it('parseHeldDiplomas : trie, refuse code répété / code inconnu / date future / forme invalide', () => {
    expect(
      parseHeldDiplomas(
        {
          diplomas: [
            { code: 'SF1', obtainedAt: null },
            { code: 'AF1', obtainedAt: '2023-03-14' },
          ],
        },
        '2026-10-16',
      ),
    ).toEqual([
      { code: 'AF1', obtainedAt: '2023-03-14' },
      { code: 'SF1', obtainedAt: null },
    ]);
    expect(
      parseHeldDiplomas(
        {
          diplomas: [
            { code: 'AF1', obtainedAt: '2023-03-14' },
            { code: 'AF1', obtainedAt: null },
          ],
        },
        '2026-10-16',
      ),
    ).toBeNull();
    expect(parseHeldDiplomas({ diplomas: ['AF1'] }, '2026-10-16')).toBeNull();
    expect(
      parseHeldDiplomas(
        { diplomas: [{ code: 'AF2', obtainedAt: null }] },
        '2026-10-16',
      ),
    ).toBeNull();
    expect(
      parseHeldDiplomas(
        { diplomas: [{ code: 'AF1', obtainedAt: '2027-01-01' }] },
        '2026-10-16',
      ),
    ).toBeNull();
  });

  it('parseValidityYears : toutes les clés, entier de 1 à 99 ou null', () => {
    expect(
      parseValidityYears({ validityYears: DEFAULT_VALIDITY_YEARS }),
    ).toEqual(DEFAULT_VALIDITY_YEARS);
    expect(
      parseValidityYears({
        validityYears: { ...DEFAULT_VALIDITY_YEARS, AI: 0 },
      }),
    ).toBeNull();
    expect(
      parseValidityYears({
        validityYears: { ...DEFAULT_VALIDITY_YEARS, AI: 2.5 },
      }),
    ).toBeNull();
    expect(VALIDITY_YEARS_MAX).toBe(99);
    expect(
      parseValidityYears({
        validityYears: { ...DEFAULT_VALIDITY_YEARS, AI: 99 },
      }),
    ).toEqual({ ...DEFAULT_VALIDITY_YEARS, AI: 99 });
    expect(
      parseValidityYears({
        validityYears: { ...DEFAULT_VALIDITY_YEARS, AI: 100 },
      }),
    ).toBeNull();
    const partial: Record<string, number | null> = {
      ...DEFAULT_VALIDITY_YEARS,
    };
    delete partial['CQP'];
    expect(parseValidityYears({ validityYears: partial })).toBeNull();
  });
});
