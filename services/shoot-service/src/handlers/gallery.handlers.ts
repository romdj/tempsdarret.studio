import { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { ownsShoot, sessionOf, type Session } from '@tempsdarret/shared/auth';
import { Shoot } from '@tempsdarret/shared/schemas/shoot.schema';
import { isGuest } from '../persistence/guests';
import { GalleryService, GalleryViewer } from '../services/gallery.service';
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
    const visible = await this.visibleShoot(request);
    if (!visible) {
      await reply.code(404).send({ code: 404, message: 'Gallery not found' });
      return;
    }
    await reply.send({ data: await this.galleryService.getGallery(visible.shoot, visible.viewer) });
  }

  async setFavourite(
    request: FastifyRequest<{ Params: PhotoParams }>,
    reply: FastifyReply,
    isFavourite: boolean
  ): Promise<void> {
    const { photoId } = request.params;
    const visible = await this.visibleShoot(request);
    if (visible?.viewer === 'guest') {
      await reply.code(403).send({ code: 403, message: 'Guests cannot choose favourites' });
      return;
    }
    if (!visible || !await this.galleryService.setFavourite(visible.shoot.id, photoId, isFavourite)) {
      await reply.code(404).send({ code: 404, message: 'Photo not found' });
      return;
    }
    await reply.send({ data: { id: photoId, isFavourite } });
  }

  // Clients and guests see the gallery once delivered, not while photos are sorted
  private async visibleShoot(
    request: FastifyRequest<{ Params: ShootParams }>
  ): Promise<{ shoot: Shoot; viewer: GalleryViewer } | null> {
    const shoot = await this.shootService.getShoot(request.params.shootId);
    const viewer = shoot && await viewerOf(sessionOf(request), shoot);
    if (!shoot || !viewer) {
      return null;
    }
    const isDelivered = shoot.status === 'delivered' || shoot.status === 'archived';
    return viewer === 'photographer' || isDelivered ? { shoot, viewer } : null;
  }
}

const viewerOf = async (session: Session, shoot: Shoot): Promise<GalleryViewer | null> => {
  if (ownsShoot(session, shoot)) {
    return session.role;
  }
  return session.role === 'client' && await isGuest(shoot.id, session.email) ? 'guest' : null;
};

export function registerGalleryRoutes(fastify: FastifyInstance, handlers: GalleryHandlers): void {
  const access = { config: { access: 'client' as const } };
  const favourite = '/shoots/:shootId/favourites/:photoId';

  fastify.get<{ Params: ShootParams }>('/shoots/:shootId/gallery', access, handlers.getGallery.bind(handlers));
  fastify.put<{ Params: PhotoParams }>(favourite, access, async (request, reply) =>
    handlers.setFavourite(request, reply, true));
  fastify.delete<{ Params: PhotoParams }>(favourite, access, async (request, reply) =>
    handlers.setFavourite(request, reply, false));
}
