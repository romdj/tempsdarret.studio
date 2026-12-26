import { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { canAccessShoot, sessionOf } from '@tempsdarret/shared/auth';
import { Shoot } from '@tempsdarret/shared/schemas/shoot.schema';
import { GalleryService } from '../services/gallery.service';
import { ShootService } from '../services/shoot.service';

interface ShootParams { shootId: string }
interface PhotoParams extends ShootParams { photoId: string }

export class GalleryHandlers {
  constructor(
    private readonly shootService: ShootService,
    private readonly galleryService: GalleryService
  ) {}

  async getGallery(
    request: FastifyRequest<{ Params: ShootParams }>,
    reply: FastifyReply
  ): Promise<void> {
    const shoot = await this.visibleShoot(request);
    if (!shoot) {
      await reply.code(404).send({ code: 404, message: 'Gallery not found' });
      return;
    }
    await reply.send({ data: await this.galleryService.getGallery(shoot) });
  }

  async setFavourite(
    request: FastifyRequest<{ Params: PhotoParams }>,
    reply: FastifyReply,
    isFavourite: boolean
  ): Promise<void> {
    const { photoId } = request.params;
    const shoot = await this.visibleShoot(request);
    if (!shoot || !await this.galleryService.setFavourite(shoot.id, photoId, isFavourite)) {
      await reply.code(404).send({ code: 404, message: 'Photo not found' });
      return;
    }
    await reply.send({ data: { id: photoId, isFavourite } });
  }

  // A client sees the gallery once it is delivered, not while photos are sorted
  private async visibleShoot(
    request: FastifyRequest<{ Params: ShootParams }>
  ): Promise<Shoot | null> {
    const session = sessionOf(request);
    const shoot = await this.shootService.getShoot(request.params.shootId);
    if (!shoot || !canAccessShoot(session, shoot.id)) {
      return null;
    }
    const isDelivered = shoot.status === 'delivered' || shoot.status === 'archived';
    return session.role === 'photographer' || isDelivered ? shoot : null;
  }
}

export function registerGalleryRoutes(fastify: FastifyInstance, handlers: GalleryHandlers): void {
  const access = { config: { access: 'client' as const } };
  const favourite = '/shoots/:shootId/favourites/:photoId';

  fastify.get<{ Params: ShootParams }>('/shoots/:shootId/gallery', access, handlers.getGallery.bind(handlers));
  fastify.put<{ Params: PhotoParams }>(favourite, access, async (request, reply) =>
    handlers.setFavourite(request, reply, true));
  fastify.delete<{ Params: PhotoParams }>(favourite, access, async (request, reply) =>
    handlers.setFavourite(request, reply, false));
}
