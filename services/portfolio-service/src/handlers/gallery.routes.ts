import { FastifyInstance } from 'fastify';
import { GalleryQuery } from '@tempsdarret/shared/schemas/portfolio.schema';
import { GalleryHandlers } from './gallery.handlers.js';

export function registerGalleryRoutes(fastify: FastifyInstance, handlers: GalleryHandlers): void {
  // Gallery CRUD operations
  fastify.post('/galleries', handlers.createGallery.bind(handlers));
  fastify.get<{ Querystring: GalleryQuery }>('/galleries', { config: { access: 'public' } }, handlers.listGalleries.bind(handlers));
  fastify.get<{ Params: { galleryId: string } }>('/galleries/:galleryId', { config: { access: 'public' } }, handlers.getGallery.bind(handlers));
  fastify.patch('/galleries/:galleryId', handlers.updateGallery.bind(handlers));
  fastify.delete('/galleries/:galleryId', handlers.deleteGallery.bind(handlers));

  // Gallery images
  fastify.post('/galleries/:galleryId/images', handlers.addImagesToGallery.bind(handlers));
  fastify.get<{ Params: { galleryId: string } }>('/galleries/:galleryId/images', { config: { access: 'public' } }, handlers.getGalleryImages.bind(handlers));
}
