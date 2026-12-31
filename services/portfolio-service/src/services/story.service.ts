import { z } from 'zod';
import type { EventHandler } from '@tempsdarret/shared/messaging';
import type { SetGalleryPhotosRequest } from '@tempsdarret/shared/schemas/portfolio.schema';
import {
  GalleryImageModel, GalleryModel, type IGalleryDocument, type IGalleryImageDocument
} from '../shared/contracts/galleries.mongoose.js';
import { PortfolioModel, type IPortfolioDocument } from '../shared/contracts/portfolios.mongoose.js';
import { EventPublisher } from '../shared/messaging/event-publisher.js';
import { generateGalleryImageId } from '../shared/utils/id.js';
import { findPhotos, photoIdsOfShoot, removePhotos, savePhoto, type KnownPhoto } from '../persistence/photos.js';

interface Texts { title: string; description?: string }

/** A published photo. file-service serves it at `/files/{id}/public`. */
export interface StoryPhoto {
  id: string;
  width: number;
  height: number;
  caption?: string;
}

export interface StorySummary {
  category: string;
  slug: string;
  fr: Texts;
  en: Texts;
  cover: StoryPhoto;
  photoCount: number;
}

export interface Story extends StorySummary {
  photos: StoryPhoto[];
}

export class UnknownPhotosError extends Error {
  constructor(readonly fileIds: string[]) {
    super('Some photos do not exist, or have no web version yet');
    this.name = 'UnknownPhotosError';
  }
}

const isStory = (gallery: IGalleryDocument): boolean =>
  gallery.isPublished && gallery.type !== 'client_gallery';

/**
 * What visitors see: the published galleries of a portfolio, which are the
 * stories of a category. This is also the only place that decides which photos
 * are public, and it tells file-service whenever that changes.
 */
export class StoryService {
  // One change at a time, so the last list announced is the last one saved
  private turn: Promise<unknown> = Promise.resolve();

  constructor(private readonly eventPublisher: EventPublisher) {}

  private async inTurn<T>(change: () => Promise<T>): Promise<T> {
    const result = this.turn.then(change);
    this.turn = result.catch(() => undefined);
    return result;
  }

  async list(): Promise<StorySummary[]> {
    const portfolios = await PortfolioModel.find({ visibility: 'public' }).sort({ displayOrder: 1, createdAt: -1 });
    const stories: StorySummary[] = [];
    for (const portfolio of portfolios) {
      const galleries = await GalleryModel
        .find({ portfolioId: portfolio.id as string })
        .sort({ displayOrder: 1, createdAt: -1 });
      for (const gallery of galleries.filter(isStory)) {
        const story = await this.read(portfolio, gallery);
        if (story) {
          const { category, slug, fr, en, cover, photoCount } = story;
          stories.push({ category, slug, fr, en, cover, photoCount });
        }
      }
    }
    return stories;
  }

  /** An unlisted category is not in the list, but its address works. */
  async get(category: string, slug: string): Promise<Story | null> {
    const portfolio = await PortfolioModel.findOne({ urlSlug: category, visibility: { $ne: 'private' } });
    const gallery = portfolio && await GalleryModel.findOne({ portfolioId: portfolio.id as string, slug });
    return portfolio && gallery && isStory(gallery) ? this.read(portfolio, gallery) : null;
  }

  /** Returns false when there is no such gallery. */
  async setPhotos(galleryId: string, { photos }: SetGalleryPhotosRequest): Promise<boolean> {
    if (!await GalleryModel.exists({ id: galleryId })) {
      return false;
    }
    const known = await findPhotos(photos.map((photo) => photo.fileId));
    const unknown = photos.map((photo) => photo.fileId).filter((id) => !known.has(id));
    if (unknown.length > 0) {
      throw new UnknownPhotosError(unknown);
    }
    await this.inTurn(async () => {
      const added = photos.map(({ fileId, caption, isCover }, displayOrder) => ({
        id: generateGalleryImageId(), galleryId, fileId, caption, displayOrder, isFeatured: isCover ?? false
      }));
      // The previous choice goes last, so a crash cannot lose both
      await GalleryImageModel.insertMany(added);
      await GalleryImageModel.deleteMany({ galleryId, id: { $nin: added.map(({ id }) => id) } });
    });
    await this.announce(galleryId);
    return true;
  }

  /**
   * Tells file-service every photo a visitor may see through this gallery, which
   * is none when it is hidden or deleted. Always the full list, so an event
   * that arrives twice changes nothing.
   */
  async announce(galleryId: string): Promise<void> {
    await this.inTurn(async () => this.publishPhotosOf(galleryId));
  }

  private async publishPhotosOf(galleryId: string): Promise<void> {
    const gallery = await GalleryModel.findOne({ id: galleryId });
    const visible = gallery && isStory(gallery) &&
      await PortfolioModel.exists({ id: gallery.portfolioId, visibility: { $ne: 'private' } });
    const images = visible ? await GalleryImageModel.find({ galleryId }) : [];
    await this.eventPublisher.publish('galleries', {
      eventType: 'gallery.public-photos',
      galleryId,
      fileIds: images.map((image) => image.fileId),
      timestamp: new Date().toISOString()
    }, galleryId);
  }

  /** On each start: a crash may have come between a change and its announcement. */
  async announceAll(): Promise<void> {
    for (const { id } of await GalleryModel.find().select('id').lean<{ id: string }[]>()) {
      await this.announce(id);
    }
  }

  /** Hides a gallery before it is deleted: once gone, nobody would announce it again. */
  async withdraw(galleryId: string): Promise<void> {
    await GalleryModel.updateOne({ id: galleryId }, { isPublished: false });
    await this.announce(galleryId);
  }

  async announcePortfolio(portfolioId: string): Promise<void> {
    for (const gallery of await GalleryModel.find({ portfolioId })) {
      await this.announce(gallery.id as string);
    }
  }

  readonly eventHandlers = {
    'file.processed': async (event): Promise<void> => {
      const photo = fileProcessedSchema.parse(event);
      if (photo.processingStatus === 'completed' && photo.width !== undefined && photo.height !== undefined) {
        const { fileId, shootId, width, height } = photo;
        await savePhoto({ _id: fileId, shootId, width, height });
      }
    },
    'file.deleted': async (event): Promise<void> => {
      await this.forget([z.object({ fileId: z.string() }).parse(event).fileId]);
    },
    // The client's photos leave the public site with their shoot
    'shoot.deleted': async (event): Promise<void> => {
      const { shootId } = z.object({ shootId: z.string().min(1) }).parse(event);
      const galleries = await GalleryModel.find({ shootId });
      for (const { id } of galleries as { id: string }[]) {
        await this.withdraw(id);
        await GalleryImageModel.deleteMany({ galleryId: id });
        await GalleryModel.deleteOne({ id });
      }
      await this.forget(await photoIdsOfShoot(shootId));
    }
  } satisfies Record<string, EventHandler>;

  private async forget(fileIds: string[]): Promise<void> {
    const galleryIds: string[] = await GalleryImageModel.distinct('galleryId', { fileId: { $in: fileIds } });
    await GalleryImageModel.deleteMany({ fileId: { $in: fileIds } });
    for (const galleryId of galleryIds) {
      await this.announce(galleryId);
    }
    await removePhotos(fileIds);
  }

  private async read(portfolio: IPortfolioDocument, gallery: IGalleryDocument): Promise<Story | null> {
    const images = await GalleryImageModel.find({ galleryId: gallery.id as string }).sort({ displayOrder: 1 });
    const known = await findPhotos(images.map((image) => image.fileId));
    const photos = images.flatMap((image) => toPhoto(image, known.get(image.fileId)));
    const coverId = images.find((image) => image.isFeatured && known.has(image.fileId))?.fileId;
    const cover = photos.find((photo) => photo.id === coverId) ?? photos[0];
    if (!cover || !gallery.slug) {
      return null;
    }
    const { title, description } = gallery;
    const fr = { title, ...(description && { description }) };
    const english = gallery.en?.description ?? description;
    return {
      category: portfolio.urlSlug,
      slug: gallery.slug,
      fr,
      en: { title: gallery.en?.title ?? title, ...(english && { description: english }) },
      cover,
      photoCount: photos.length,
      photos
    };
  }
}

const toPhoto = ({ caption }: IGalleryImageDocument, photo?: KnownPhoto): StoryPhoto[] =>
  photo ? [{ id: photo._id, width: photo.width, height: photo.height, ...(caption && { caption }) }] : [];

const fileProcessedSchema = z.object({
  fileId: z.string(),
  shootId: z.string(),
  processingStatus: z.string(),
  // Only photos that got web versions have dimensions
  width: z.number().optional(),
  height: z.number().optional()
});
