import {
  GalleryModel,
  IGalleryDocument,
  GalleryImageModel,
  IGalleryImageDocument
} from '../shared/contracts/galleries.mongoose.js';
import {
  CreateGalleryRequest,
  GalleryQuery,
  AddGalleryImagesRequest
} from '@tempsdarret/shared/schemas/portfolio.schema';
import { generateGalleryId, generateGalleryImageId } from '../shared/utils/id.js';

export type GalleryListQuery = GalleryQuery & {
  /** Only what a visitor who is not signed in may see */
  publicOnly?: boolean;
};

export class GalleryRepository {
  async create(galleryData: CreateGalleryRequest): Promise<IGalleryDocument> {
    const galleryDoc = new GalleryModel({
      id: generateGalleryId(),
      ...galleryData
    });

    return await galleryDoc.save();
  }

  async findById(galleryId: string): Promise<IGalleryDocument | null> {
    return await GalleryModel.findOne({ id: galleryId }).exec();
  }

  async updateById(galleryId: string, updateData: Partial<CreateGalleryRequest>): Promise<IGalleryDocument | null> {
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
      ...(query.isPublished !== undefined && { isPublished: query.isPublished }),
      ...(query.publicOnly && {
        isPublished: true,
        type: query.type && query.type !== 'client_gallery' ? query.type : { $ne: 'client_gallery' }
      })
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
