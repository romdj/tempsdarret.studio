import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { SetGalleryPhotosRequestSchema } from '@tempsdarret/shared/schemas/portfolio.schema';
import { UnknownPhotosError, type StoryService } from '../services/story.service.js';

export function registerStoryRoutes(fastify: FastifyInstance, stories: StoryService): void {
  const visitors = { config: { access: 'public' as const } };

  fastify.get('/stories', visitors, async () => ({ data: await stories.list() }));

  fastify.get<{ Params: { category: string; slug: string } }>(
    '/stories/:category/:slug', visitors, async (request, reply) => {
      const story = await stories.get(request.params.category, request.params.slug);
      return story ? { data: story } : reply.code(404).send({ code: 404, message: 'Story not found' });
    }
  );

  fastify.put<{ Params: { galleryId: string } }>('/galleries/:galleryId/photos', async (request, reply) => {
    const body = SetGalleryPhotosRequestSchema.safeParse(request.body);
    if (!body.success) {
      return reply.code(400).send({ code: 400, message: z.prettifyError(body.error) });
    }
    try {
      return await stories.setPhotos(request.params.galleryId, body.data)
        ? { data: { photoCount: body.data.photos.length } }
        : await reply.code(404).send({ code: 404, message: 'Gallery not found' });
    } catch (error) {
      if (error instanceof UnknownPhotosError) {
        return reply.code(400).send({ code: 400, message: error.message, fileIds: error.fileIds });
      }
      throw error;
    }
  });
}
