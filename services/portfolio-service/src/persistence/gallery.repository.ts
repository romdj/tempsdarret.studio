import {
  GalleryModel,
  IGalleryDocument,
  GalleryImageModel,
  IGalleryImageDocument
} from '../shared/contracts/galleries.mongoose.js';
import {
  CreateGalleryRequest,
  UpdateGalleryRequest,
  GalleryQuery,
  AddGalleryImagesRequest
} from '@tempsdarret/shared/schemas/portfolio.schema';
import { generateGalleryId, generateGalleryImageId } from '../shared/utils/id.js';

export type GalleryListQuery = GalleryQuery;

export class GalleryRepository {
  async create(galleryData: CreateGalleryRequest): Promise<IGalleryDocument> {
    const galleryDoc = new GalleryModel({
      id: generateGalleryId(),
      ...galleryData,
      ...(galleryData.type !== 'client_gallery' && {
        slug: galleryData.slug ?? await this.freeSlug(galleryData.portfolioId, galleryData.title)
      })
    });

    return await galleryDoc.save();
  }

  /** "Emma & Louis" becomes emma-louis, or emma-louis-2 when that is taken. */
  private async freeSlug(portfolioId: string, title: string): Promise<string> {
    const base = title
      .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
      .toLowerCase().replace(/[^a-z0-9]+/g, '-')
      .slice(0, 50).replace(/^-+|-+$/g, '') || 'story';
    let slug = base;
    for (let n = 2; await GalleryModel.exists({ portfolioId, slug }); n++) {
      slug = `${base}-${n}`;
    }
    return slug;
  }

  async findById(galleryId: string): Promise<IGalleryDocument | null> {
    return await GalleryModel.findOne({ id: galleryId }).exec();
  }

  async updateById(galleryId: string, updateData: UpdateGalleryRequest): Promise<IGalleryDocument | null> {
    return await GalleryModel.findOneAndUpdate(
      { id: galleryId },
      updateData,
      { new: true }
    ).exec();
  }

  async findMany(query: GalleryListQuery): Promise<{ galleries: IGalleryDocument[], total: number }> {
    const filter = {
      ...(query.portfolioId && { portfolioId: query.portfolioId }),
      ...(query.shootId && { shootId: query.shootId }),
      ...(query.type && { type: query.type }),
      ...(query.isPublished !== undefined && { isPublished: query.isPublished })
    };

    const skip = ((query.page ?? 1) - 1) * (query.limit ?? 20);

    const [galleries, total] = await Promise.all([
      GalleryModel.find(filter)
        .sort({ displayOrder: 1, createdAt: -1 })
        .skip(skip)
        .limit(query.limit ?? 20)
        .exec(),
      GalleryModel.countDocuments(filter).exec()
    ]);

    return { galleries, total };
  }

  async deleteById(galleryId: string): Promise<boolean> {
    await GalleryImageModel.deleteMany({ galleryId });
    const result = await GalleryModel.deleteOne({ id: galleryId }).exec();
    return result.deletedCount > 0;
  }

  // Gallery Images
  async addImages(galleryId: string, request: AddGalleryImagesRequest): Promise<IGalleryImageDocument[]> {
    const startOrder = request.startOrder ?? 0;

    const imageDocs = request.fileIds.map((fileId, index) => ({
      id: generateGalleryImageId(),
      galleryId,
      fileId,
      displayOrder: startOrder + index,
      isFeatured: false
    }));

    return await GalleryImageModel.insertMany(imageDocs);
  }

  async getImages(galleryId: string): Promise<IGalleryImageDocument[]> {
    return await GalleryImageModel.find({ galleryId })
      .sort({ displayOrder: 1 })
      .exec();
  }

  async deleteImage(imageId: string): Promise<boolean> {
    const result = await GalleryImageModel.deleteOne({ id: imageId }).exec();
    return result.deletedCount > 0;
  }
}
