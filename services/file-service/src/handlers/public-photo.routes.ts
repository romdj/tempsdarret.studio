import type { FastifyInstance } from 'fastify';
import { isPublicPhoto } from '../persistence/public-photos.js';
import type { FileService } from '../services/FileService.js';
import { VARIANT_RESOLUTIONS } from '../shared/contracts/files.api.js';

/**
 * The photos of the public site, for anyone. Only their web sizes, and only
 * while they are part of a published story.
 */
export function registerPublicPhotoRoute(fastify: FastifyInstance, files: FileService): void {
  fastify.get<{ Params: { fileId: string }; Querystring: { resolution?: string } }>(
    '/files/:fileId/public', { config: { access: 'public' } }, async (request, reply) => {
      const { fileId } = request.params;
      const resolution = VARIANT_RESOLUTIONS.find((size) => size === (request.query.resolution ?? 'high'));
      const file = resolution && await isPublicPhoto(fileId) ? await files.getFileById(fileId) : null;
      const stats = resolution && file && !file.photographerOnly
        ? await files.getFileStats(files.getStoragePath(file, resolution))
        : null;
      if (!stats?.exists) {
        return reply.code(404).send({ success: false, error: { code: 'PHOTO_NOT_FOUND', message: 'Photo not found' } });
      }

      const etag = `"${fileId}-${stats.size}-${stats.mtimeMs}"`;
      // An hour at most between taking a photo off the site and browsers forgetting it
      reply.header('Cache-Control', 'public, max-age=3600').header('ETag', etag).type('image/jpeg');
      if (request.headers['if-none-match'] === etag) {
        return reply.code(304).send();
      }
      reply.header('Content-Length', String(stats.size));
      return reply.send(await files.createDownloadStream(fileId, undefined, resolution));
    }
  );
}
