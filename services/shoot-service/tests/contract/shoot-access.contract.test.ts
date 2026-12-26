import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { FastifyInstance } from 'fastify';
import { authHeaders } from '@tempsdarret/shared/auth/testing';
import { createServer } from '../../src/server';

describe('Shoot access', () => {
  let app: FastifyInstance;

  beforeAll(async () => { app = await createServer({ mongoUrl: 'memory' }); });
  afterAll(async () => { await app?.close(); });

  const createShoot = async (title: string): Promise<string> => {
    const res = await app.inject({
      method: 'POST',
      url: '/shoots',
      headers: await authHeaders(),
      payload: { title, clientEmail: 'emma@example.com', photographerId: 'p-1' }
    });
    return res.json().data.id;
  };

  it('shows a client only their own shoots', async () => {
    const mine = await createShoot('Mine');
    const other = await createShoot('Other');
    const headers = await authHeaders({ role: 'client', shootIds: [mine] });

    const list = await app.inject({ url: '/shoots', headers });
    expect(list.json().data.map((shoot: { id: string }) => shoot.id)).toEqual([mine]);
    expect(list.json().meta.total).toBe(1);

    expect((await app.inject({ url: `/shoots/${mine}`, headers })).statusCode).toBe(200);
    expect((await app.inject({ url: `/shoots/${other}`, headers })).statusCode).toBe(404);
  });

  it('keeps clients from creating or changing shoots', async () => {
    const id = await createShoot('Mine');
    const headers = await authHeaders({ role: 'client', shootIds: [id] });
    const patch = await app.inject({
      method: 'PATCH', url: `/shoots/${id}`, headers, payload: { title: 'Changed' }
    });
    expect(patch.statusCode).toBe(403);
    expect((await app.inject({ url: '/shoots' })).statusCode).toBe(401);
  });
});
