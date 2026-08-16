import { health } from './health';

describe('health', () => {
  it('reports an ok status', () => {
    expect(health()).toEqual({ status: 'ok' });
  });
});
