import { FastifyInstance } from 'fastify';
import { TokenParams, TokenQuery } from './magic-link.params';
import { MagicLinkRequest } from '../shared/contracts/invites.dto';
import { MagicLinkHandlers } from './magic-link.handlers';

export function registerMagicLinkRoutes(fastify: FastifyInstance, handlers: MagicLinkHandlers): void {
  // Health check
  fastify.get('/health', { config: { access: 'public' } }, handlers.healthCheck.bind(handlers));

  // Magic link validation
  fastify.get<{ Params: TokenParams; Querystring: TokenQuery }>('/magic-link/:token', { config: { access: 'public' } }, handlers.validateMagicLink.bind(handlers));

  // Ask for a link by email: an expired one, or the photographer signing in
  fastify.post<{ Body: MagicLinkRequest }>('/magic-link', { config: { access: 'public' } }, handlers.requestLink.bind(handlers));
}
