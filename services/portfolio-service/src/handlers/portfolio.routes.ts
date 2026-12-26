import { FastifyInstance } from 'fastify';
import { PortfolioQuery } from '@tempsdarret/shared/schemas/portfolio.schema';
import { PortfolioHandlers } from './portfolio.handlers.js';

export function registerPortfolioRoutes(fastify: FastifyInstance, handlers: PortfolioHandlers): void {
  // Portfolio CRUD operations
  fastify.post('/portfolios', handlers.createPortfolio.bind(handlers));
  fastify.get<{ Querystring: PortfolioQuery }>('/portfolios', { config: { access: 'public' } }, handlers.listPortfolios.bind(handlers));
  fastify.get<{ Params: { portfolioId: string } }>('/portfolios/:portfolioId', { config: { access: 'public' } }, handlers.getPortfolio.bind(handlers));
  fastify.get<{ Params: { urlSlug: string } }>('/portfolios/slug/:urlSlug', { config: { access: 'public' } }, handlers.getPortfolioBySlug.bind(handlers));
  fastify.patch('/portfolios/:portfolioId', handlers.updatePortfolio.bind(handlers));
  fastify.delete('/portfolios/:portfolioId', handlers.deletePortfolio.bind(handlers));
}
