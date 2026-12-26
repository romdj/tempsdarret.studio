import { FastifyInstance } from 'fastify';
import { ShootQuery } from '@tempsdarret/shared/schemas/shoot.schema';
import { ShootHandlers } from './shoot.handlers';

export function registerShootRoutes(
  fastify: FastifyInstance,
  handlers: ShootHandlers
): void {
  // Health check
  fastify.get('/health', { config: { access: 'public' } }, handlers.healthCheck.bind(handlers));
  
  // Shoot CRUD operations (matches our TypeSpec API)
  fastify.post('/shoots', handlers.createShoot.bind(handlers));
  fastify.get<{ Querystring: ShootQuery }>('/shoots', { config: { access: 'client' } }, handlers.listShoots.bind(handlers));
  fastify.get<{ Params: { shootId: string } }>('/shoots/:shootId', { config: { access: 'client' } }, handlers.getShoot.bind(handlers));
  fastify.patch('/shoots/:shootId', handlers.updateShoot.bind(handlers));
  fastify.delete('/shoots/:shootId', handlers.deleteShoot.bind(handlers));
}