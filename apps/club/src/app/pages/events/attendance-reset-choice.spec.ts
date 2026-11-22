import { of } from 'rxjs';
import { vi } from 'vitest';
import { attendanceResetChoice } from './attendance-reset-choice';

describe('attendanceResetChoice', () => {
  const META = 'Match U15 · désormais dimanche 29 novembre, 10:00';

  it('textes et option présélectionnée', () => {
    const data = attendanceResetChoice(META, () => of(null));
    expect(data.kicker).toBe('Modifier l’évènement');
    expect(data.title).toBe('Réponses déjà données');
    expect(data.meta).toBe(META);
    expect(data.confirmLabel).toBe('Enregistrer');
    expect(data.choice?.initial).toBe('keep');
    expect(
      data.choice?.options.map(({ key, label, sub, confirmLabel }) => ({
        key,
        label,
        sub,
        confirmLabel,
      })),
    ).toEqual([
      {
        key: 'keep',
        label: 'Garder les réponses',
        sub: 'Les invités sont prévenus du changement.',
        confirmLabel: 'Enregistrer',
      },
      {
        key: 'reset',
        label: 'Remettre à zéro',
        sub: 'Tous les invités repassent sans réponse et sont prévenus.',
        confirmLabel: 'Enregistrer',
      },
    ]);
  });

  it('chaque option enregistre avec son choix', () => {
    const save = vi.fn(() => of(null));
    const data = attendanceResetChoice(META, save);
    data.choice?.options[1].action().subscribe();
    expect(save).toHaveBeenLastCalledWith('reset');
    data.choice?.options[0].action().subscribe();
    expect(save).toHaveBeenLastCalledWith('keep');
  });
});
