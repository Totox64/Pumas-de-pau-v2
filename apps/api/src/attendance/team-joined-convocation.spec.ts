import { vi } from 'vitest';
import type { Bindings } from '../bindings';
import { convenePlayerOfGainedTeams } from './team-joined-convocation';

describe('convocation d’arrivée dans une équipe', () => {
  it('ne rejette jamais et ne journalise que la classe d’erreur', async () => {
    const err = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const env = {
      DB: {
        prepare: () => {
          throw new Error('D1 down: user p1, team t1');
        },
      },
    } as unknown as Bindings;

    await expect(
      convenePlayerOfGainedTeams(env, 'p1', ['t1'], 'admin'),
    ).resolves.toBeUndefined();

    expect(err.mock.calls).toEqual([
      ['push-presences: convocation d’arrivée en échec', 'Error'],
    ]);
    err.mockRestore();
  });
});
