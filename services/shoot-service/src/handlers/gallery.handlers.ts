import { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { canAccessShoot, sessionOf, type Session } from '@tempsdarret/shared/auth';
import { Shoot } from '@tempsdarret/shared/schemas/shoot.schema';
import { guestShootIds, isGuest } from '../persistence/guests';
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

  /** The delivered shoots someone shared with this person, without the client's details. */
  async listShared(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const ids = await guestShootIds(sessionOf(request).email);
    const shoots = await Promise.all(ids.map(async (id) => this.shootService.getShoot(id)));
    await reply.send({
      data: shoots.flatMap((shoot) =>
        shoot && isDelivered(shoot) ? [this.galleryService.describe(shoot)] : [])
    });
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
    const viewer = shoot && await viewerOf(sessionOf(request), shoot.id);
    if (!shoot || !viewer) {
      return null;
    }
    return viewer === 'photographer' || isDelivered(shoot) ? { shoot, viewer } : null;
  }
}

const isDelivered = ({ status }: Shoot): boolean => status === 'delivered' || status === 'archived';

const viewerOf = async (session: Session, shootId: string): Promise<GalleryViewer | null> => {
  if (canAccessShoot(session, shootId)) {
    return session.role;
  }
  return await isGuest(shootId, session.email) ? 'guest' : null;
};

export function registerGalleryRoutes(fastify: FastifyInstance, handlers: GalleryHandlers): void {
  const access = { config: { access: 'client' as const } };
  const favourite = '/shoots/:shootId/favourites/:photoId';

  fastify.get('/shoots/shared', access, handlers.listShared.bind(handlers));
  fastify.get<{ Params: ShootParams }>('/shoots/:shootId/gallery', access, handlers.getGallery.bind(handlers));
  fastify.put<{ Params: PhotoParams }>(favourite, access, async (request, reply) =>
    handlers.setFavourite(request, reply, true));
  fastify.delete<{ Params: PhotoParams }>(favourite, access, async (request, reply) =>
    handlers.setFavourite(request, reply, false));
}
