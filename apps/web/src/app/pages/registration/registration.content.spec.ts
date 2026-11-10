import { REGISTRATION_SECTIONS } from './registration.content';

describe('Texte de la page Inscription', () => {
  it('compte trois sections dans l’ordre, aux ids uniques', () => {
    const ids = REGISTRATION_SECTIONS.map((s) => s.id);
    expect(ids).toEqual(['avant', 'apres', 'question']);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('liste les cinq pièces à préparer', () => {
    const list = REGISTRATION_SECTIONS[0].blocks.find((b) => b.kind === 'list');
    expect(list).toEqual({
      kind: 'list',
      items: [
        "Photo d'identité récente",
        'RIB',
        'Charte du club signée',
        'Attestation de santé, ou certificat médical de moins de 6 mois si une réponse au questionnaire est positive',
        "Première inscription dès 16 ans : pièce d'identité",
      ],
    });
  });

  it('ne contient aucun placeholder', () => {
    expect(JSON.stringify(REGISTRATION_SECTIONS)).not.toContain('placeholder');
  });

  it('la section question renvoie à l’e-mail du club', () => {
    const question = REGISTRATION_SECTIONS.find((s) => s.id === 'question');
    expect(JSON.stringify(question?.blocks)).toContain('{"ref":"clubEmail"}');
  });
});
