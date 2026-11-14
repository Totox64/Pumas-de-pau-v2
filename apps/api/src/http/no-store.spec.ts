import { Hono } from 'hono';
import { describe, expect, it } from 'vitest';
import type { AppEnv } from '../bindings';
import { noStore } from './no-store';

const app = new Hono<AppEnv>()
  .use('*', noStore)
  .get('/json', (c) => c.json({ ok: true }))
  .get('/raw', () => new Response('raw', { status: 201 }))
  .get('/boom', () => {
    throw new Error('boom');
  });

describe('noStore', () => {
  it('ajoute no-store à une réponse c.json', async () => {
    const res = await app.request('/json');
    expect(res.headers.get('cache-control')).toBe('no-store');
  });

  it('ajoute no-store à une réponse construite hors de c.json', async () => {
    const res = await app.request('/raw');
    expect(res.status).toBe(201);
    expect(res.headers.get('cache-control')).toBe('no-store');
  });

  it('ajoute no-store à une erreur levée par un handler suivant', async () => {
    const res = await app.request('/boom');
    expect(res.status).toBe(500);
    expect(res.headers.get('cache-control')).toBe('no-store');
  });
});
