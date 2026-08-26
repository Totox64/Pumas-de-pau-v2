import { createApp } from '../app';

describe('GET /api/health', () => {
  it('répond 200 avec un statut ok', async () => {
    const app = createApp();

    const res = await app.request('/api/health');

    expect(res.status).toBe(200);
    await expect(res.json()).resolves.toEqual({ status: 'ok' });
  });

  it('expose le content-type JSON', async () => {
    const app = createApp();

    const res = await app.request('/api/health');

    expect(res.headers.get('content-type')).toContain('application/json');
  });
});
