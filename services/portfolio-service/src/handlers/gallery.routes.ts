import { FastifyInstance } from 'fastify';
import { GalleryQuery } from '@tempsdarret/shared/schemas/portfolio.schema';
import { GalleryHandlers } from './gallery.handlers.js';

export function registerGalleryRoutes(fastify: FastifyInstance, handlers: GalleryHandlers): void {
  // For the photographer only; visitors read /stories
  // Gallery CRUD operations
  fastify.post('/galleries', handlers.createGallery.bind(handlers));
  fastify.get<{ Querystring: GalleryQuery }>('/galleries', handlers.listGalleries.bind(handlers));
  fastify.get<{ Params: { galleryId: string } }>('/galleries/:galleryId', handlers.getGallery.bind(handlers));
  fastify.patch('/galleries/:galleryId', handlers.updateGallery.bind(handlers));
  fastify.delete('/galleries/:galleryId', handlers.deleteGallery.bind(handlers));

  // Gallery images
  fastify.post('/galleries/:galleryId/images', handlers.addImagesToGallery.bind(handlers));
  fastify.get<{ Params: { galleryId: string } }>('/galleries/:galleryId/images', handlers.getGalleryImages.bind(handlers));
}
