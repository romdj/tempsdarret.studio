import { FastifyInstance } from 'fastify';
import { TokenParams, TokenQuery } from './magic-link.params';
import { MagicLinkHandlers } from './magic-link.handlers';

export function registerMagicLinkRoutes(fastify: FastifyInstance, handlers: MagicLinkHandlers): void {
  // Health check
  fastify.get('/health', { config: { access: 'public' } }, handlers.healthCheck.bind(handlers));

  // Magic link validation
  fastify.get<{ Params: TokenParams; Querystring: TokenQuery }>('/magic-link/:token', { config: { access: 'public' } }, handlers.validateMagicLink.bind(handlers));
}